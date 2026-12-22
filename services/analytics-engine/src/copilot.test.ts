import { describe, expect, it, vi, beforeEach } from 'vitest'
import { Command, INTERRUPT, MemorySaver, isInterrupted } from '@langchain/langgraph'

vi.mock('@postpilot/ai', () => ({
  chatCompletion: vi.fn(),
}))

vi.mock('./db.js', () => ({
  getChannelById: vi.fn(),
  getChannelsByCreator: vi.fn(async () => []),
  getInsightByPostId: vi.fn(),
  getMetricsByCreatorAndRange: vi.fn(async () => []),
  getMetricsByPostId: vi.fn(),
  getMetricsByPostIds: vi.fn(async () => []),
  getPostById: vi.fn(),
  getPublishedPostsByCreator: vi.fn(async () => []),
}))

import { chatCompletion } from '@postpilot/ai'
import { getPostById } from './db.js'
import { buildCopilotGraph } from './copilot.js'

function makeGraph(executeWrite = vi.fn(async () => ({ ok: true }))) {
  return {
    graph: buildCopilotGraph({
      checkpointer: new MemorySaver(),
      llm: chatCompletion,
      executeWrite,
    }),
    executeWrite,
  }
}

function initialState(overrides: Record<string, unknown> = {}) {
  return {
    messages: [{ role: 'user' as const, content: 'How am I doing?' }],
    creatorId: 'creator-1',
    authorization: 'Bearer user-token',
    rangeDays: 30,
    timezone: 'UTC',
    ...overrides,
  }
}

describe('analytics copilot graph', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns a direct answer when no tools are requested', async () => {
    vi.mocked(chatCompletion).mockResolvedValueOnce({
      content: 'You are doing well.',
      model: 'test/model',
    })

    const { graph } = makeGraph()
    const result = await graph.invoke(initialState(), {
      configurable: { thread_id: 'direct' },
    })

    expect(result.answer).toBe('You are doing well.')
  })

  it('pauses before a write tool and executes it only after approval', async () => {
    vi.mocked(chatCompletion)
      .mockResolvedValueOnce({
        content: '',
        model: 'test/model',
        toolCalls: [{ id: 'call_1', name: 'cancel_post', arguments: '{"post_id":"post-1"}' }],
      })
      .mockResolvedValueOnce({ content: 'The post was cancelled.', model: 'test/model' })
    vi.mocked(getPostById).mockResolvedValue({ id: 'post-1', creator_id: 'creator-1' } as never)

    const { graph, executeWrite } = makeGraph()
    const config = { configurable: { thread_id: 'approval' } }

    const first = await graph.invoke(initialState(), config)
    expect(isInterrupted(first)).toBe(true)
    expect(first[INTERRUPT][0]?.value?.action?.name).toBe('cancel_post')
    expect(executeWrite).not.toHaveBeenCalled()

    const second = await graph.invoke(
      new Command({
        resume: { approved: true },
        update: { authorization: 'Bearer user-token' },
      }),
      config,
    )

    expect(executeWrite).toHaveBeenCalledOnce()
    expect(second.answer).toBe('The post was cancelled.')
  })

  it('does not execute a write when the user declines', async () => {
    vi.mocked(chatCompletion)
      .mockResolvedValueOnce({
        content: '',
        model: 'test/model',
        toolCalls: [{ id: 'call_1', name: 'retry_post', arguments: '{"post_id":"post-1"}' }],
      })
      .mockResolvedValueOnce({ content: 'Okay, I left it alone.', model: 'test/model' })
    vi.mocked(getPostById).mockResolvedValue({ id: 'post-1', creator_id: 'creator-1' } as never)

    const { graph, executeWrite } = makeGraph()
    const config = { configurable: { thread_id: 'decline' } }

    await graph.invoke(initialState(), config)
    const result = await graph.invoke(new Command({ resume: { approved: false } }), config)

    expect(executeWrite).not.toHaveBeenCalled()
    expect(result.answer).toBe('Okay, I left it alone.')
  })

  it('scopes read tools to the authenticated creator', async () => {
    vi.mocked(chatCompletion)
      .mockResolvedValueOnce({
        content: '',
        model: 'test/model',
        toolCalls: [
          { id: 'call_1', name: 'get_post_insight', arguments: '{"post_id":"post-1"}' },
        ],
      })
      .mockResolvedValueOnce({ content: 'That post is not yours.', model: 'test/model' })
    vi.mocked(getPostById).mockResolvedValue({ id: 'post-1', creator_id: 'someone-else' } as never)

    const { graph } = makeGraph()
    const result = await graph.invoke(initialState(), {
      configurable: { thread_id: 'scoping' },
    })

    expect(result.toolTrace[0].result).toEqual({ error: 'Post not found for this creator.' })
  })

  it('stops after the maximum number of steps', async () => {
    vi.mocked(chatCompletion).mockResolvedValue({
      content: '',
      model: 'test/model',
      toolCalls: [{ id: 'call_1', name: 'list_channels', arguments: '{}' }],
    })

    const { graph } = makeGraph()
    const result = await graph.invoke(initialState(), {
      configurable: { thread_id: 'steps' },
    })

    expect(chatCompletion).toHaveBeenCalledTimes(6)
    expect(result.answer).toMatch(/could not finish/i)
  })
})

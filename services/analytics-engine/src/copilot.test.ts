import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@postpilot/ai', () => ({
  chatCompletion: vi.fn(),
}))

vi.mock('./db.js', () => ({
  getChannelsByCreator: vi.fn(async () => []),
  getInsightByPostId: vi.fn(),
  getMetricsByCreatorAndRange: vi.fn(async () => []),
  getMetricsByPostId: vi.fn(),
  getMetricsByPostIds: vi.fn(async () => []),
  getPostById: vi.fn(),
  getPublishedPostsByCreator: vi.fn(async () => []),
}))

import { chatCompletion } from '@postpilot/ai'
import { getInsightByPostId, getPostById } from './db.js'
import { runCopilot } from './copilot.js'

const baseInput = { creatorId: 'creator-1', question: 'How am I doing?' }

describe('runCopilot', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns a direct answer when no tools are requested', async () => {
    vi.mocked(chatCompletion).mockResolvedValueOnce({
      content: 'You are doing well.',
      model: 'test/model',
    })

    const result = await runCopilot(baseInput)

    expect(result.answer).toBe('You are doing well.')
    expect(result.toolCalls).toEqual([])
  })

  it('executes a tool and feeds the result back to the model', async () => {
    vi.mocked(chatCompletion)
      .mockResolvedValueOnce({
        content: '',
        model: 'test/model',
        toolCalls: [
          { id: 'call_1', name: 'get_dashboard_summary', arguments: '{"range_days":30}' },
        ],
      })
      .mockResolvedValueOnce({ content: 'You had no views.', model: 'test/model' })

    const result = await runCopilot(baseInput)

    expect(result.toolCalls).toHaveLength(1)
    expect(result.toolCalls[0].name).toBe('get_dashboard_summary')
    expect(result.answer).toBe('You had no views.')

    const secondMessages = vi.mocked(chatCompletion).mock.calls[1][0]
    expect(secondMessages.some((message) => message.role === 'tool')).toBe(true)
  })

  it('scopes post tools to the authenticated creator', async () => {
    vi.mocked(getPostById).mockResolvedValue({ id: 'post-1', creator_id: 'someone-else' } as never)
    vi.mocked(chatCompletion)
      .mockResolvedValueOnce({
        content: '',
        model: 'test/model',
        toolCalls: [{ id: 'call_1', name: 'get_post_insight', arguments: '{"post_id":"post-1"}' }],
      })
      .mockResolvedValueOnce({ content: 'That post is not yours.', model: 'test/model' })

    const result = await runCopilot(baseInput)

    expect(result.toolCalls[0].result).toEqual({ error: 'Post not found for this creator.' })
    expect(getInsightByPostId).not.toHaveBeenCalled()
  })

  it('stops after the maximum number of tool steps', async () => {
    vi.mocked(chatCompletion).mockResolvedValue({
      content: '',
      model: 'test/model',
      toolCalls: [{ id: 'call_1', name: 'list_channels', arguments: '{}' }],
    })

    const result = await runCopilot(baseInput)

    expect(chatCompletion).toHaveBeenCalledTimes(4)
    expect(result.answer).toMatch(/could not finish/i)
  })
})

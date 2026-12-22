// Deterministic scenario evals for the copilot graph. The scripted LLM stands
// in for the model so the suite is fast, free and stable in CI. A live-model
// variant can reuse the same fixtures by swapping makeScriptedLlm.

import { describe, expect, it, vi } from 'vitest'
import { Command, MemorySaver, isInterrupted } from '@langchain/langgraph'
import type { chatCompletion, ChatCompletionResult } from '@postpilot/ai'
import { buildCopilotGraph } from './copilot.js'
import scenarios from '../evals/copilot.json'

vi.mock('./db.js', () => {
  const metric = (postId: string, views: number, engagement: number) => ({
    id: `metric-${postId}`,
    post_id: postId,
    platform: 'tiktok',
    ingested_at: new Date(),
    views,
    likes: Math.round(views / 10),
    comments: 3,
    shares: 1,
    watch_time_seconds: 30,
    engagement_rate: engagement,
  })
  const post = (id: string) => ({
    id,
    creator_id: 'creator-1',
    channel_id: 'channel-1',
    status: 'published',
    published_at: new Date(),
    scheduled_at: new Date(),
    retry_count: 0,
    created_at: new Date(),
    updated_at: new Date(),
  })

  return {
    getChannelById: vi.fn(async () => ({
      id: 'channel-1',
      creator_id: 'creator-1',
      platform: 'tiktok',
      platform_username: 'postpilot',
      status: 'active',
      token_expires_at: new Date(),
    })),
    getChannelsByCreator: vi.fn(async () => [
      {
        id: 'channel-1',
        creator_id: 'creator-1',
        platform: 'tiktok',
        platform_username: 'postpilot',
        status: 'active',
        token_expires_at: new Date(),
      },
    ]),
    getInsightByPostId: vi.fn(async () => ({
      id: 'insight-1',
      post_id: 'post-1',
      creator_id: 'creator-1',
      channel_id: 'channel-1',
      factors: [
        { label: 'Saves', description: 'Saves were high.', impact: 'positive', magnitude: 'high' },
      ],
      recommendation: 'Keep posting saves-worthy content.',
      generated_at: new Date(),
    })),
    getMetricsByCreatorAndRange: vi.fn(async () => [
      metric('post-1', 1000, 0.12),
      metric('post-2', 200, 0.04),
    ]),
    getMetricsByPostId: vi.fn(async () => metric('post-1', 1000, 0.12)),
    getMetricsByPostIds: vi.fn(async () => [
      metric('post-1', 1000, 0.12),
      metric('post-2', 200, 0.04),
    ]),
    getPostById: vi.fn(async () => post('post-1')),
    getPublishedPostsByCreator: vi.fn(async () => [post('post-1'), post('post-2')]),
    insertCopilotAction: vi.fn(async () => undefined),
  }
})

interface ScriptStep {
  content?: string
  toolCalls?: Array<{ id: string; name: string; arguments: string }>
}

interface EvalCase {
  name: string
  question: string
  script: ScriptStep[]
  approve?: boolean
  expectedTools: string[]
  expectedWriteCalls?: number
  expectedAnswer?: string
}

function makeScriptedLlm(script: ScriptStep[]): typeof chatCompletion {
  let index = 0
  const llm = async (): Promise<ChatCompletionResult> => {
    const step = script[index] ?? { content: 'Done.' }
    index += 1
    return {
      content: step.content ?? '',
      model: 'eval/model',
      ...(step.toolCalls ? { toolCalls: step.toolCalls } : {}),
    }
  }
  return llm as unknown as typeof chatCompletion
}

const cases = scenarios as EvalCase[]

describe('copilot scenario evals', () => {
  for (const scenario of cases) {
    it(scenario.name, async () => {
      const executeWrite = vi.fn(async () => ({ ok: true }))
      const graph = buildCopilotGraph({
        checkpointer: new MemorySaver(),
        llm: makeScriptedLlm(scenario.script),
        executeWrite,
        audit: vi.fn(async () => undefined),
      })
      const config = { configurable: { thread_id: `eval-${scenario.name}` } }

      let result = await graph.invoke(
        {
          messages: [{ role: 'user', content: scenario.question }],
          creatorId: 'creator-1',
          authorization: 'Bearer test-token',
          rangeDays: 30,
          timezone: 'UTC',
        },
        config,
      )

      if (isInterrupted(result)) {
        result = await graph.invoke(
          new Command({ resume: { approved: scenario.approve ?? false } }),
          config,
        )
      }

      const toolNames = result.toolTrace.map((entry) => entry.name)
      expect(toolNames).toEqual(expect.arrayContaining(scenario.expectedTools))
      expect(executeWrite).toHaveBeenCalledTimes(scenario.expectedWriteCalls ?? 0)

      if (scenario.expectedAnswer) {
        expect(result.answer.toLowerCase()).toContain(scenario.expectedAnswer.toLowerCase())
      }
    })
  }
})

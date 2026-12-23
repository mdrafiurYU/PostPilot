import { describe, expect, it, vi, beforeEach } from 'vitest'
import { Command, MemorySaver, isInterrupted } from '@langchain/langgraph'
import type { chatCompletion } from '@postpilot/ai'

vi.mock('./db.js', () => ({
  getReadyAssetsByCreator: vi.fn(async () => [
    { id: 'asset-1', filename: 'video.mp4', media_type: 'video', created_at: new Date() },
  ]),
  getChannelsByCreator: vi.fn(async () => [
    {
      id: 'channel-1',
      platform: 'tiktok',
      platform_username: 'creator',
      status: 'active',
    },
  ]),
  getBrandVoiceForCreator: vi.fn(async () => null),
  getPerformanceProfile: vi.fn(async () => null),
  insertAutopilotPlan: vi.fn(async () => 'plan-1'),
  updateAutopilotPlanStatus: vi.fn(async () => undefined),
  insertAutopilotItems: vi.fn(async (planId: string, items: Array<Record<string, unknown>>) =>
    items.map((item, index) => ({
      id: `item-${index}`,
      plan_id: planId,
      status: 'proposed',
      post_id: null,
      ...item,
    })),
  ),
  updateAutopilotItem: vi.fn(async () => undefined),
  getAutopilotPlan: vi.fn(async () => ({
    id: 'plan-1',
    creator_id: 'creator-1',
    thread_id: 'thread-1',
  })),
}))

import { getChannelsByCreator } from './db.js'
import { buildAutopilotGraph, validateProposedItems } from './autopilot.js'

function scriptedLlm(content: string): typeof chatCompletion {
  return (async () => ({ content, model: 'eval/model' })) as unknown as typeof chatCompletion
}

const PLAN_JSON = JSON.stringify({
  items: [
    {
      scheduled_at: '2030-01-02T09:00:00Z',
      channel_id: 'channel-1',
      asset_id: 'asset-1',
      caption: 'First post from autopilot',
    },
  ],
})

function initialState() {
  return {
    creatorId: 'creator-1',
    authorization: 'Bearer user-token',
    planId: 'plan-1',
    goal: 'Grow on TikTok',
    cadencePerWeek: 3,
    startDate: '2030-01-01',
    endDate: '2030-01-07',
    timezone: 'UTC',
  }
}

describe('validateProposedItems', () => {
  const input = {
    startDate: '2030-01-01',
    endDate: '2030-01-07',
    maxItems: 10,
    channelIds: new Set(['channel-1']),
    assetIds: new Set(['asset-1']),
    channelLabels: new Map([['channel-1', 'tiktok @creator']]),
    assetLabels: new Map([['asset-1', 'video.mp4']]),
  }

  it('keeps valid items and drops unknown ids, past dates and empty captions', () => {
    const items = validateProposedItems(
      {
        items: [
          {
            scheduled_at: '2030-01-02T09:00:00Z',
            channel_id: 'channel-1',
            asset_id: 'asset-1',
            caption: 'Valid',
          },
          {
            scheduled_at: '2030-01-02T10:00:00Z',
            channel_id: 'other',
            asset_id: 'asset-1',
            caption: 'Unknown channel',
          },
          {
            scheduled_at: '2020-01-02T10:00:00Z',
            channel_id: 'channel-1',
            asset_id: 'asset-1',
            caption: 'Past',
          },
          { scheduled_at: '2030-01-02T11:00:00Z', channel_id: 'channel-1', caption: '   ' },
          {
            scheduled_at: '2030-01-02T09:00:00Z',
            channel_id: 'channel-1',
            asset_id: 'asset-1',
            caption: 'Duplicate slot',
          },
        ],
      },
      input,
    )

    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      caption: 'Valid',
      channel_label: 'tiktok @creator',
      asset_filename: 'video.mp4',
    })
  })

  it('throws when the model does not return an items array', () => {
    expect(() => validateProposedItems({ nope: true }, input)).toThrow(/items array/i)
  })
})

describe('autopilot graph', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('pauses for approval and schedules approved items', async () => {
    const schedulePost = vi.fn(async () => 'post-1')
    const graph = buildAutopilotGraph({
      checkpointer: new MemorySaver(),
      llm: scriptedLlm(PLAN_JSON),
      schedulePost,
    })
    const config = { configurable: { thread_id: 'autopilot-approve' } }

    const first = await graph.invoke(initialState(), config)
    expect(isInterrupted(first)).toBe(true)
    expect(schedulePost).not.toHaveBeenCalled()

    const second = await graph.invoke(new Command({ resume: { approved: true } }), config)

    expect(schedulePost).toHaveBeenCalledOnce()
    expect(second.answer).toContain('Scheduled 1 post')
    expect(second.scheduledPostIds).toEqual(['post-1'])
  })

  it('does not schedule anything when the plan is declined', async () => {
    const schedulePost = vi.fn(async () => 'post-1')
    const graph = buildAutopilotGraph({
      checkpointer: new MemorySaver(),
      llm: scriptedLlm(PLAN_JSON),
      schedulePost,
    })
    const config = { configurable: { thread_id: 'autopilot-decline' } }

    await graph.invoke(initialState(), config)
    const result = await graph.invoke(new Command({ resume: { approved: false } }), config)

    expect(schedulePost).not.toHaveBeenCalled()
    expect(result.answer).toBe('Plan declined. Nothing was scheduled.')
  })

  it('stops early when the creator has no active channels', async () => {
    vi.mocked(getChannelsByCreator).mockResolvedValueOnce([])
    const graph = buildAutopilotGraph({
      checkpointer: new MemorySaver(),
      llm: scriptedLlm(PLAN_JSON),
      schedulePost: vi.fn(),
    })

    const result = await graph.invoke(initialState(), {
      configurable: { thread_id: 'autopilot-no-channels' },
    })

    expect(result.answer).toContain('Connect at least one active channel')
    expect(isInterrupted(result)).toBe(false)
  })
})

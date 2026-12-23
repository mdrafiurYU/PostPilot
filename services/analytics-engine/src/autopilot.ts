// Autopilot planner. A LangGraph workflow that turns a creator's goal into a
// content plan, pauses for approval, then schedules the approved posts.

import { randomUUID } from 'crypto'
import {
  Annotation,
  Command,
  END,
  INTERRUPT,
  START,
  StateGraph,
  interrupt,
  isInterrupted,
} from '@langchain/langgraph'
import type { BaseCheckpointSaver } from '@langchain/langgraph'
import { chatCompletion, parseJsonObject } from '@postpilot/ai'
import { createLogger } from '@postpilot/logger'
import {
  getAutopilotPlan,
  getBrandVoiceForCreator,
  getChannelsByCreator,
  getPerformanceProfile,
  getReadyAssetsByCreator,
  insertAutopilotItems,
  insertAutopilotPlan,
  updateAutopilotItem,
  updateAutopilotPlanStatus,
} from './db.js'
import { callGateway } from './gatewayClient.js'
import { getCheckpointer } from './checkpointer.js'

const logger = createLogger('analytics-engine')

const DAY_MS = 24 * 60 * 60 * 1000

export interface AutopilotItemProposal {
  id?: string
  scheduled_at: string
  channel_id: string
  channel_label: string
  asset_id: string | null
  asset_filename: string | null
  caption: string
}

export interface AutopilotRunResult {
  threadId: string
  planId: string
  status: 'completed' | 'approval_required'
  items?: AutopilotItemProposal[]
  answer?: string
  scheduledPostIds?: string[]
  costUsd?: number
}

export class AutopilotPlanNotFoundError extends Error {
  constructor() {
    super('Autopilot plan not found for this creator.')
    this.name = 'AutopilotPlanNotFoundError'
  }
}

const AutopilotState = Annotation.Root({
  creatorId: Annotation<string>(),
  authorization: Annotation<string>({ reducer: (_left, right) => right, default: () => '' }),
  planId: Annotation<string>({ reducer: (_left, right) => right, default: () => '' }),
  goal: Annotation<string>(),
  cadencePerWeek: Annotation<number>({ reducer: (_left, right) => right, default: () => 3 }),
  startDate: Annotation<string>(),
  endDate: Annotation<string>(),
  timezone: Annotation<string>({ reducer: (_left, right) => right, default: () => 'UTC' }),
  assets: Annotation<Array<{ id: string; filename: string; media_type: string }>>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  channels: Annotation<Array<{ id: string; platform: string; username: string }>>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  brandVoice: Annotation<{ tone: string; description: string | null; banned_words: string[] } | null>(
    { reducer: (_left, right) => right, default: () => null },
  ),
  bestTime: Annotation<{ platform: string | null; hour: number | null; day: number | null } | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  items: Annotation<AutopilotItemProposal[]>({ reducer: (_left, right) => right, default: () => [] }),
  approved: Annotation<boolean | null>({ reducer: (_left, right) => right, default: () => null }),
  scheduledPostIds: Annotation<string[]>({
    reducer: (left, right) => left.concat(right),
    default: () => [],
  }),
  answer: Annotation<string>({ reducer: (_left, right) => right, default: () => '' }),
  costUsd: Annotation<number>({ reducer: (left, right) => left + right, default: () => 0 }),
})

type AutopilotStateType = typeof AutopilotState.State

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00Z`)
}

function weeksBetween(startDate: string, endDate: string): number {
  const span = parseDateOnly(endDate).getTime() - parseDateOnly(startDate).getTime()
  return Math.max(1, Math.ceil(span / (7 * DAY_MS)))
}

interface ValidateInput {
  startDate: string
  endDate: string
  maxItems: number
  channelIds: Set<string>
  assetIds: Set<string>
  channelLabels: Map<string, string>
  assetLabels: Map<string, string>
}

export function validateProposedItems(value: unknown, input: ValidateInput): AutopilotItemProposal[] {
  const rawItems = (value as { items?: unknown })?.items
  if (!Array.isArray(rawItems)) throw new Error('Plan response is missing an items array')

  const start = parseDateOnly(input.startDate).getTime()
  const end = parseDateOnly(input.endDate).getTime() + DAY_MS - 1
  const now = Date.now()
  const seen = new Set<string>()
  const items: AutopilotItemProposal[] = []

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>

    const scheduledAt = typeof item.scheduled_at === 'string' ? new Date(item.scheduled_at) : null
    const channelId = typeof item.channel_id === 'string' ? item.channel_id : ''
    const assetId = typeof item.asset_id === 'string' ? item.asset_id : null
    const caption = typeof item.caption === 'string' ? item.caption.trim() : ''

    if (!scheduledAt || Number.isNaN(scheduledAt.getTime())) continue
    const time = scheduledAt.getTime()
    if (time < Math.max(start, now) || time > end) continue
    if (!input.channelIds.has(channelId)) continue
    if (assetId && !input.assetIds.has(assetId)) continue
    if (!caption || caption.length > 2200) continue

    const dedupe = `${scheduledAt.toISOString()}|${channelId}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)

    items.push({
      scheduled_at: scheduledAt.toISOString(),
      channel_id: channelId,
      channel_label: input.channelLabels.get(channelId) ?? channelId,
      asset_id: assetId,
      asset_filename: assetId ? input.assetLabels.get(assetId) ?? null : null,
      caption,
    })
  }

  return items
    .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())
    .slice(0, input.maxItems)
}

function buildPlanPrompt(state: AutopilotStateType, maxItems: number): string {
  const channels = state.channels
    .map((channel) => `- ${channel.id} (${channel.platform} @${channel.username})`)
    .join('\n')
  const assets = state.assets.map((asset) => `- ${asset.id} (${asset.filename})`).join('\n')

  const voice = state.brandVoice
    ? `Tone: ${state.brandVoice.tone}. ${state.brandVoice.description ?? ''} Banned words: ${
        state.brandVoice.banned_words.join(', ') || 'none'
      }.`
    : 'No brand voice configured.'

  const timing = state.bestTime
    ? `Best platform: ${state.bestTime.platform ?? 'unknown'}. Best hour (UTC): ${
        state.bestTime.hour ?? 'unknown'
      }. Best day (0=Sun): ${state.bestTime.day ?? 'unknown'}.`
    : 'No performance history yet.'

  return `Create a content plan for this creator.

Goal: ${state.goal}
Cadence: ${state.cadencePerWeek} posts per week
Window: ${state.startDate} to ${state.endDate} (${state.timezone})
Maximum items: ${maxItems}

Available channels:
${channels}

Available assets:
${assets}

Brand voice: ${voice}
Performance memory: ${timing}

Rules:
- Only use channel_id and asset_id values from the lists above.
- Every scheduled_at must be inside the window, in the future, and spaced to respect the cadence.
- Rotate assets and channels when possible.
- Write a platform-appropriate caption for each item, matching the brand voice.
- Prefer the best-performing platform and posting time when it makes sense.

Return JSON only: { "items": [ { "scheduled_at": "ISO-8601", "channel_id": "...", "asset_id": "...", "caption": "..." } ] }`
}

interface AutopilotGraphOptions {
  checkpointer: BaseCheckpointSaver
  llm?: typeof chatCompletion
  schedulePost?: (
    item: AutopilotItemProposal,
    context: { creatorId: string; authorization: string },
  ) => Promise<string>
}

async function defaultSchedulePost(
  item: AutopilotItemProposal,
  context: { creatorId: string; authorization: string },
): Promise<string> {
  const post = (await callGateway(
    '/posts',
    'POST',
    {
      creator_id: context.creatorId,
      channel_id: item.channel_id,
      ...(item.asset_id ? { asset_id: item.asset_id } : {}),
      caption: item.caption,
      scheduled_at: item.scheduled_at,
    },
    context.authorization,
  )) as { id?: string }
  return post?.id ?? ''
}

export function buildAutopilotGraph(options: AutopilotGraphOptions) {
  const llm = options.llm ?? chatCompletion
  const schedulePost = options.schedulePost ?? defaultSchedulePost

  async function loadContextNode(state: AutopilotStateType) {
    const [assets, channels, brandVoice, performance] = await Promise.all([
      getReadyAssetsByCreator(state.creatorId),
      getChannelsByCreator(state.creatorId),
      getBrandVoiceForCreator(state.creatorId),
      getPerformanceProfile(state.creatorId),
    ])

    return {
      assets: assets.map((asset) => ({
        id: asset.id,
        filename: asset.filename,
        media_type: asset.media_type,
      })),
      channels: channels
        .filter((channel) => channel.status === 'active')
        .map((channel) => ({
          id: channel.id,
          platform: channel.platform,
          username: channel.platform_username,
        })),
      brandVoice: brandVoice
        ? {
            tone: brandVoice.tone,
            description: brandVoice.description,
            banned_words: brandVoice.banned_words,
          }
        : null,
      bestTime: performance
        ? {
            platform: performance.best_platform,
            hour: performance.best_hour,
            day: performance.best_day,
          }
        : null,
    }
  }

  async function planNode(state: AutopilotStateType) {
    if (state.assets.length === 0 || state.channels.length === 0) {
      const answer =
        state.channels.length === 0
          ? 'Connect at least one active channel before using Autopilot.'
          : 'Upload and process at least one asset before using Autopilot.'
      await updateAutopilotPlanStatus(state.planId, 'no_candidates')
      return { answer }
    }

    const maxItems = Math.min(
      Math.max(state.cadencePerWeek * weeksBetween(state.startDate, state.endDate), 1),
      20,
    )

    const result = await llm(
      [
        {
          role: 'system',
          content:
            'You are PostPilot Autopilot. Build a practical, platform-aware content plan. Return valid JSON only.',
        },
        { role: 'user', content: buildPlanPrompt(state, maxItems) },
      ],
      {
        temperature: 0.4,
        // The reasoning model can spend a lot of tokens before emitting JSON.
        maxTokens: 2500,
        onUsage: (usage, model) => logger.info({ usage, model }, '[autopilot] OpenRouter usage'),
        onRetry: ({ model, attempt, status }) =>
          logger.warn({ model, attempt, status }, '[autopilot] retrying OpenRouter request'),
      },
    )

    const items = validateProposedItems(parseJsonObject(result.content), {
      startDate: state.startDate,
      endDate: state.endDate,
      maxItems,
      channelIds: new Set(state.channels.map((channel) => channel.id)),
      assetIds: new Set(state.assets.map((asset) => asset.id)),
      channelLabels: new Map(
        state.channels.map((channel) => [channel.id, `${channel.platform} @${channel.username}`]),
      ),
      assetLabels: new Map(state.assets.map((asset) => [asset.id, asset.filename])),
    })

    if (items.length === 0) {
      await updateAutopilotPlanStatus(state.planId, 'no_candidates')
      return {
        answer: 'I could not build a valid plan from your current assets and channels.',
        costUsd: result.usage?.cost ?? 0,
      }
    }

    const stored = await insertAutopilotItems(
      state.planId,
      items.map((item) => ({
        scheduled_at: new Date(item.scheduled_at),
        channel_id: item.channel_id,
        asset_id: item.asset_id,
        caption: item.caption,
      })),
    )

    return {
      items: items.map((item, index) => ({ ...item, id: stored[index]?.id })),
      costUsd: result.usage?.cost ?? 0,
    }
  }

  async function approvalNode(state: AutopilotStateType) {
    const decision = interrupt({ plan_id: state.planId, items: state.items }) as {
      approved?: boolean
    }
    return { approved: Boolean(decision?.approved) }
  }

  async function scheduleNode(state: AutopilotStateType) {
    const created: string[] = []

    for (const item of state.items) {
      try {
        const postId = await schedulePost(item, {
          creatorId: state.creatorId,
          authorization: state.authorization,
        })
        if (item.id) {
          await updateAutopilotItem(item.id, { status: 'scheduled', postId: postId || null })
        }
        if (postId) created.push(postId)
      } catch (error) {
        logger.error({ error, itemId: item.id }, '[autopilot] failed to schedule item')
        if (item.id) await updateAutopilotItem(item.id, { status: 'failed' })
      }
    }

    return { scheduledPostIds: created }
  }

  async function finalizeNode(state: AutopilotStateType) {
    if (state.approved === false) {
      for (const item of state.items) {
        if (item.id) await updateAutopilotItem(item.id, { status: 'skipped' })
      }
      await updateAutopilotPlanStatus(state.planId, 'declined')
      return { answer: 'Plan declined. Nothing was scheduled.' }
    }

    const status = state.scheduledPostIds.length > 0 ? 'scheduled' : 'failed'
    await updateAutopilotPlanStatus(state.planId, status)

    return {
      answer:
        state.scheduledPostIds.length > 0
          ? `Scheduled ${state.scheduledPostIds.length} post(s) from your autopilot plan.`
          : 'I could not schedule any of the planned posts. Check your channels and try again.',
    }
  }

  return new StateGraph(AutopilotState)
    .addNode('load_context', loadContextNode)
    .addNode('plan', planNode)
    .addNode('approval', approvalNode)
    .addNode('schedule', scheduleNode)
    .addNode('finalize', finalizeNode)
    .addEdge(START, 'load_context')
    .addEdge('load_context', 'plan')
    .addConditionalEdges('plan', (state) => (state.items.length > 0 ? 'approval' : END), [
      'approval',
      END,
    ])
    .addConditionalEdges('approval', (state) => (state.approved ? 'schedule' : 'finalize'), [
      'schedule',
      'finalize',
    ])
    .addEdge('schedule', 'finalize')
    .addEdge('finalize', END)
    .compile({ checkpointer: options.checkpointer })
}

let graphPromise: Promise<ReturnType<typeof buildAutopilotGraph>> | null = null

function getGraph(): Promise<ReturnType<typeof buildAutopilotGraph>> {
  if (!graphPromise) {
    graphPromise = getCheckpointer().then((checkpointer) => buildAutopilotGraph({ checkpointer }))
  }
  return graphPromise
}

function toResult(threadId: string, planId: string, state: unknown): AutopilotRunResult {
  const values = state as Partial<AutopilotStateType>

  if (isInterrupted<{ plan_id: string; items: AutopilotItemProposal[] }>(state)) {
    const payload = state[INTERRUPT][0]?.value
    return {
      threadId,
      planId,
      status: 'approval_required',
      items: payload?.items ?? values.items ?? [],
    }
  }

  return {
    threadId,
    planId,
    status: 'completed',
    answer: values.answer ?? '',
    scheduledPostIds: values.scheduledPostIds ?? [],
    costUsd: values.costUsd ?? 0,
  }
}

export async function startAutopilot(input: {
  creatorId: string
  authorization: string
  goal: string
  cadencePerWeek?: number
  startDate: string
  endDate: string
  timezone?: string
}): Promise<AutopilotRunResult> {
  const threadId = randomUUID()
  const cadencePerWeek = input.cadencePerWeek ?? 3
  const planId = await insertAutopilotPlan({
    creatorId: input.creatorId,
    threadId,
    goal: input.goal,
    cadencePerWeek,
    startDate: input.startDate,
    endDate: input.endDate,
  })

  const graph = await getGraph()
  const state = await graph.invoke(
    {
      creatorId: input.creatorId,
      authorization: input.authorization,
      planId,
      goal: input.goal,
      cadencePerWeek,
      startDate: input.startDate,
      endDate: input.endDate,
      timezone: input.timezone ?? 'UTC',
    },
    { configurable: { thread_id: threadId } },
  )

  return toResult(threadId, planId, state)
}

export async function resumeAutopilot(input: {
  threadId: string
  planId: string
  creatorId: string
  authorization: string
  approved: boolean
}): Promise<AutopilotRunResult> {
  const plan = await getAutopilotPlan(input.planId, input.creatorId)
  if (!plan || plan.thread_id !== input.threadId) throw new AutopilotPlanNotFoundError()

  const graph = await getGraph()
  const state = await graph.invoke(
    new Command({
      resume: { approved: input.approved },
      update: { authorization: input.authorization },
    }),
    { configurable: { thread_id: input.threadId } },
  )

  return toResult(input.threadId, input.planId, state)
}

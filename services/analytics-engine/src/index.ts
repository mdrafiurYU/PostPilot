import { createLogger, requestIdMiddleware } from '@postpilot/logger'
const logger = createLogger('analytics-engine')

// Analytics Engine — Express HTTP server
// Consumes post.published events, ingests metrics, generates insights,
// and exposes the performance dashboard aggregation endpoint.
// Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6

import express, { type Express } from 'express'
import type { Request, Response } from 'express'
import type { Platform, PostMetrics } from '@postpilot/types'
import type { PostPublishedEvent } from '@postpilot/events'
import { handlePostPublished } from './metricIngestion.js'
import { generateDoMoreLikeThis } from './recommendations.js'
import { CopilotThreadNotFoundError, resumeCopilot, startCopilot } from './copilot.js'
import { AutopilotPlanNotFoundError, resumeAutopilot, startAutopilot } from './autopilot.js'
import { getOrRefreshPerformanceMemory } from './performanceMemory.js'
import {
  isRewriteMode,
  MAX_CAPTION_INPUT,
  MAX_INSTRUCTION_LENGTH,
  REWRITE_MODES,
  rewriteComposerCaption,
} from './composerRewrite.js'
import type { RewriteMode } from './composerRewrite.js'
import { subscribe, startConsuming, disconnect } from './messageBus.js'
import {
  getMetricsByPostId,
  getMetricsByCreatorAndRange,
  getPublishedPostsByCreator,
  getInsightByPostId,
  getAbTestVariantMetrics,
  insertPostMetrics,
  pingDatabase,
  closePool,
} from './db.js'
import { pingRedis, closeHealthRedis } from '@postpilot/queue'

const app: Express = express()
app.use(express.json())
app.use(requestIdMiddleware(logger))

// ─── POST /events — internal event ingestion endpoint ─────────────────────────
// In production this is replaced by a Kafka/SQS consumer (task 15).

app.post('/events', async (req: Request, res: Response) => {
  const event = req.body as { type: string; payload: Record<string, unknown> }

  if (event.type === 'post.published') {
    const { postId, channelId, publishedAt, platformPostId } = event.payload as {
      postId: string
      channelId: string
      publishedAt: string
      platformPostId: string
    }
    handlePostPublished({ postId, channelId, publishedAt, platformPostId })
    return res.status(202).json({ accepted: true })
  }

  return res.status(400).json({ error: `Unhandled event type: ${event.type}` })
})

// ─── GET /analytics/dashboard — aggregated metrics ────────────────────────────
// Requirements: 5.5

app.get('/analytics/dashboard', async (req: Request, res: Response) => {
  const { creator_id, range } = req.query as Record<string, string>

  // The gateway forwards the authenticated creator id; query is a fallback.
  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (!resolvedCreatorId) {
    return res.status(422).json({ error: 'creator_id is required' })
  }

  const validRanges = ['7', '30', '90']
  if (!range || !validRanges.includes(range)) {
    return res.status(422).json({ error: 'range must be 7, 30, or 90' })
  }

  const days = parseInt(range, 10)
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const posts = await getPublishedPostsByCreator(resolvedCreatorId, since)
  const metrics = await getMetricsByCreatorAndRange(resolvedCreatorId, since)

  // Aggregate across all channels — null fields excluded per Req 5.6
  const aggregate = aggregateMetrics(metrics)

  return res.status(200).json({
    creator_id: resolvedCreatorId,
    range_days: days,
    since: since.toISOString(),
    post_count: posts.length,
    metrics_count: metrics.length,
    aggregate,
    series: buildDailySeries(metrics),
    by_platform: buildPlatformBreakdown(metrics),
  })
})

// ─── GET /analytics/posts/:postId/metrics ─────────────────────────────────────

app.get('/analytics/posts/:postId/metrics', async (req: Request, res: Response) => {
  const { postId } = req.params
  const metrics = await getMetricsByPostId(postId)
  if (!metrics) {
    return res.status(404).json({ error: 'Metrics not yet available for this post' })
  }
  return res.status(200).json(metrics)
})

// ─── GET /analytics/posts/:postId/insight ─────────────────────────────────────

app.get('/analytics/posts/:postId/insight', async (req: Request, res: Response) => {
  const { postId } = req.params
  const insight = await getInsightByPostId(postId)
  if (!insight) {
    return res.status(404).json({ error: 'Insight not yet available for this post' })
  }
  return res.status(200).json(insight)
})

// ─── GET /analytics/channels/:channelId/recommendation ───────────────────────

app.get('/analytics/channels/:channelId/recommendation', async (req: Request, res: Response) => {
  const { channelId } = req.params
  const recommendation = await generateDoMoreLikeThis(channelId)
  if (!recommendation) {
    return res.status(404).json({ error: 'Not enough published posts to generate a recommendation' })
  }
  return res.status(200).json({ channel_id: channelId, recommendation })
})

// ─── GET /analytics/performance-memory ───────────────────────────────────────

app.get('/analytics/performance-memory', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const queryCreatorId = (req.query as Record<string, string | undefined>).creator_id
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : queryCreatorId

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })

  try {
    const profile = await getOrRefreshPerformanceMemory(creatorId)
    return res.status(200).json(profile)
  } catch (err) {
    logger.error({ err }, 'performance memory request failed')
    return res.status(503).json({ error: 'Performance memory is unavailable right now.' })
  }
})

// ─── GET /analytics/ab-tests/:id ─────────────────────────────────────────────

app.get('/analytics/ab-tests/:id', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const queryCreatorId = (req.query as Record<string, string | undefined>).creator_id
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : queryCreatorId

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })

  const variants = await getAbTestVariantMetrics(creatorId, req.params.id)
  if (variants.length === 0) {
    return res.status(404).json({ error: 'No variants found for this A/B test' })
  }

  const winner = variants.reduce((best, variant) => {
    const score = variant.engagement_rate ?? 0
    const bestScore = best.engagement_rate ?? 0
    if (score > bestScore) return variant
    if (score === bestScore && (variant.views ?? 0) > (best.views ?? 0)) return variant
    return best
  })

  return res.status(200).json({
    ab_test_id: req.params.id,
    variants,
    winner_variant: winner.variant_label,
  })
})

// ─── POST /analytics/copilot — analytics assistant ───────────────────────────

app.post('/analytics/copilot', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const bodyCreatorId = (req.body as { creator_id?: string }).creator_id
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : bodyCreatorId

  const { question, range_days, timezone } = req.body as {
    question?: string
    range_days?: number
    timezone?: string
  }

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })
  if (!question || question.trim().length < 3) {
    return res.status(422).json({ error: 'question is required' })
  }
  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(503).json({ error: 'The analytics copilot is not configured.' })
  }

  try {
    const result = await startCopilot({
      creatorId,
      authorization: req.headers.authorization ?? '',
      question: question.trim(),
      rangeDays: range_days,
      timezone,
    })
    return res.status(200).json(result)
  } catch (err) {
    logger.error({ err }, 'copilot request failed')
    return res
      .status(503)
      .json({ error: 'The analytics copilot is unavailable right now. Please try again.' })
  }
})

// ─── POST /analytics/copilot/approve — resume an interrupted action ──────────

app.post('/analytics/copilot/approve', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const bodyCreatorId = (req.body as { creator_id?: string }).creator_id
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : bodyCreatorId

  const { thread_id, approved } = req.body as { thread_id?: string; approved?: boolean }

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })
  if (!thread_id || typeof approved !== 'boolean') {
    return res.status(422).json({ error: 'thread_id and approved are required' })
  }

  try {
    const result = await resumeCopilot({
      threadId: thread_id,
      creatorId,
      authorization: req.headers.authorization ?? '',
      approved,
    })
    return res.status(200).json(result)
  } catch (err) {
    if (err instanceof CopilotThreadNotFoundError) {
      return res.status(404).json({ error: err.message })
    }
    logger.error({ err }, 'copilot approval failed')
    return res
      .status(503)
      .json({ error: 'The analytics copilot is unavailable right now. Please try again.' })
  }
})

// ─── Autopilot ──────────────────────────────────────────────────────────────

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())
}

app.post('/analytics/autopilot/plan', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const bodyCreatorId = (req.body as { creator_id?: string }).creator_id
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : bodyCreatorId

  const { goal, cadence_per_week, start_date, end_date, timezone } = req.body as {
    goal?: string
    cadence_per_week?: number
    start_date?: string
    end_date?: string
    timezone?: string
  }

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })
  if (typeof goal !== 'string' || goal.trim().length < 3 || goal.length > 500) {
    return res.status(422).json({ error: 'goal must be a string of 3-500 characters' })
  }
  if (!isDateOnly(start_date) || !isDateOnly(end_date)) {
    return res.status(422).json({ error: 'start_date and end_date must be YYYY-MM-DD' })
  }
  const start = new Date(`${start_date}T00:00:00Z`)
  const end = new Date(`${end_date}T00:00:00Z`)
  if (end <= start) {
    return res.status(422).json({ error: 'end_date must be after start_date' })
  }
  if (end.getTime() - Date.now() > 90 * 24 * 60 * 60 * 1000) {
    return res.status(422).json({ error: 'end_date must be within 90 days' })
  }
  const cadence = Number(cadence_per_week ?? 3)
  if (!Number.isInteger(cadence) || cadence < 1 || cadence > 7) {
    return res.status(422).json({ error: 'cadence_per_week must be an integer from 1 to 7' })
  }
  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(503).json({ error: 'Autopilot is not configured.' })
  }

  try {
    const result = await startAutopilot({
      creatorId,
      authorization: req.headers.authorization ?? '',
      goal: goal.trim(),
      cadencePerWeek: cadence,
      startDate: start_date,
      endDate: end_date,
      timezone,
    })
    return res.status(200).json(result)
  } catch (err) {
    logger.error({ err }, 'autopilot plan failed')
    return res.status(503).json({ error: 'Autopilot is unavailable right now. Please try again.' })
  }
})

app.post('/analytics/autopilot/approve', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const bodyCreatorId = (req.body as { creator_id?: string }).creator_id
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : bodyCreatorId

  const { thread_id, plan_id, approved } = req.body as {
    thread_id?: string
    plan_id?: string
    approved?: boolean
  }

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })
  if (typeof thread_id !== 'string' || typeof plan_id !== 'string' || typeof approved !== 'boolean') {
    return res.status(422).json({ error: 'thread_id, plan_id and approved are required' })
  }

  try {
    const result = await resumeAutopilot({
      threadId: thread_id,
      planId: plan_id,
      creatorId,
      authorization: req.headers.authorization ?? '',
      approved,
    })
    return res.status(200).json(result)
  } catch (err) {
    if (err instanceof AutopilotPlanNotFoundError) {
      return res.status(404).json({ error: err.message })
    }
    logger.error({ err }, 'autopilot approval failed')
    return res.status(503).json({ error: 'Autopilot is unavailable right now. Please try again.' })
  }
})

// ─── POST /analytics/composer/rewrite — AI caption rewrite ───────────────────

const VALID_PLATFORMS = new Set(['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook'])

function isPlatform(value: unknown): value is Platform {
  return typeof value === 'string' && VALID_PLATFORMS.has(value)
}

app.post('/analytics/composer/rewrite', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const body = (req.body ?? {}) as {
    creator_id?: string
    caption?: unknown
    platform?: unknown
    mode?: unknown
    instruction?: unknown
  }
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : body.creator_id

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })
  if (typeof body.caption !== 'string' || !body.caption.trim()) {
    return res.status(422).json({ error: 'caption is required' })
  }
  if (body.caption.length > MAX_CAPTION_INPUT) {
    return res.status(422).json({
      error: `caption must be ${MAX_CAPTION_INPUT} characters or fewer`,
    })
  }
  if (!isPlatform(body.platform)) {
    return res.status(422).json({
      error: 'platform must be one of: tiktok, instagram, youtube, linkedin, facebook',
    })
  }
  if (body.mode !== undefined && !isRewriteMode(body.mode)) {
    return res.status(422).json({
      error: `mode must be one of: ${REWRITE_MODES.join(', ')}`,
    })
  }
  if (
    body.instruction !== undefined &&
    (typeof body.instruction !== 'string' || body.instruction.length > MAX_INSTRUCTION_LENGTH)
  ) {
    return res.status(422).json({
      error: `instruction must be ${MAX_INSTRUCTION_LENGTH} characters or fewer`,
    })
  }
  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(503).json({ error: 'AI rewrite is not configured.' })
  }

  const mode = (body.mode as RewriteMode | undefined) ?? 'improve'
  const instruction =
    typeof body.instruction === 'string' && body.instruction.trim()
      ? body.instruction.trim()
      : undefined

  try {
    const result = await rewriteComposerCaption({
      creatorId,
      caption: body.caption.trim(),
      platform: body.platform,
      mode,
      instruction,
    })
    return res.status(200).json({ caption: result.caption, model: result.model })
  } catch (err) {
    logger.error({ err }, 'composer rewrite failed')
    return res
      .status(503)
      .json({ error: 'AI rewrite is unavailable right now. Please try again.' })
  }
})

// ─── POST /analytics/metrics — direct metric ingestion ────────────────────────
// Accepts metric data directly (not just via post.published event).
// Requirement: 5.1, 5.6

app.post('/analytics/metrics', async (req: Request, res: Response) => {
  const { post_id, platform, views, likes, comments, shares, watch_time_seconds, engagement_rate } = req.body as {
    post_id?: string
    platform?: string
    views?: number
    likes?: number
    comments?: number
    shares?: number
    watch_time_seconds?: number
    engagement_rate?: number
  }

  if (!post_id) {
    return res.status(400).json({ error: 'post_id is required' })
  }

  if (!platform || !VALID_PLATFORMS.has(platform)) {
    return res.status(400).json({ error: 'platform must be one of: tiktok, instagram, youtube, linkedin, facebook' })
  }

  // Idempotency: skip if metrics already exist for this post
  const existing = await getMetricsByPostId(post_id)
  if (existing) {
    return res.status(409).json({ error: 'Metrics already exist for this post' })
  }

  const metrics: PostMetrics = {
    id: crypto.randomUUID(),
    post_id,
    platform: platform as Platform,
    ingested_at: new Date(),
    views,
    likes,
    comments,
    shares,
    watch_time_seconds,
    engagement_rate,
  }

  const saved = await insertPostMetrics(metrics)
  return res.status(201).json(saved)
})

// ─── Aggregation helper ───────────────────────────────────────────────────────

function aggregateMetrics(metrics: PostMetrics[]): Record<string, number | null> {
  if (metrics.length === 0) {
    return {
      total_views: null,
      total_likes: null,
      total_comments: null,
      total_shares: null,
      avg_watch_time_seconds: null,
      avg_engagement_rate: null,
    }
  }

  const sumOrNull = (field: keyof PostMetrics): number | null => {
    const values = metrics
      .map((m) => m[field] as number | undefined)
      .filter((v): v is number => v != null)
    return values.length > 0 ? values.reduce((a, b) => a + b, 0) : null
  }

  const avgOrNull = (field: keyof PostMetrics): number | null => {
    const values = metrics
      .map((m) => m[field] as number | undefined)
      .filter((v): v is number => v != null)
    return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null
  }

  return {
    total_views: sumOrNull('views'),
    total_likes: sumOrNull('likes'),
    total_comments: sumOrNull('comments'),
    total_shares: sumOrNull('shares'),
    avg_watch_time_seconds: avgOrNull('watch_time_seconds'),
    avg_engagement_rate: avgOrNull('engagement_rate'),
  }
}

/** Bucket metrics by ingestion day, aggregating each day. */
function buildDailySeries(metrics: PostMetrics[]): Array<{
  date: string
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  engagement_rate: number | null
}> {
  const buckets = new Map<string, PostMetrics[]>()

  for (const m of metrics) {
    const ingested = m.ingested_at instanceof Date ? m.ingested_at : new Date(m.ingested_at)
    const date = ingested.toISOString().slice(0, 10)
    const list = buckets.get(date) ?? []
    list.push(m)
    buckets.set(date, list)
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => {
      const agg = aggregateMetrics(list)
      return {
        date,
        views: agg.total_views,
        likes: agg.total_likes,
        comments: agg.total_comments,
        shares: agg.total_shares,
        engagement_rate: agg.avg_engagement_rate,
      }
    })
}

/** Aggregate metrics per platform for the dashboard breakdown. */
function buildPlatformBreakdown(metrics: PostMetrics[]): Array<{
  platform: Platform
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  watch_time_seconds: number | null
  engagement_rate: number | null
}> {
  const byPlatform = new Map<Platform, PostMetrics[]>()
  for (const m of metrics) {
    const list = byPlatform.get(m.platform) ?? []
    list.push(m)
    byPlatform.set(m.platform, list)
  }

  return Array.from(byPlatform.entries()).map(([platform, list]) => {
    const agg = aggregateMetrics(list)
    return {
      platform,
      views: agg.total_views,
      likes: agg.total_likes,
      comments: agg.total_comments,
      shares: agg.total_shares,
      watch_time_seconds: agg.avg_watch_time_seconds,
      engagement_rate: agg.avg_engagement_rate,
    }
  })
}

// ─── Message bus consumer ─────────────────────────────────────────────────
// Consumes post.published events and schedules metric ingestion.

async function initializeMessageBus(): Promise<void> {
  await startConsuming()

  subscribe<PostPublishedEvent>('post.published', async (event) => {
    handlePostPublished(event.payload)
  })
}

// ─── Health check ─────────────────────────────────────────────────────────

// ─── Readiness check ─────────────────────────────────────────────────────
// Verifies the service can reach its database (Cloud Run readiness probe).
app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pingDatabase()
    await pingRedis()
    res.json({ status: 'ready', service: 'analytics-engine' })
  } catch {
    res.status(503).json({ status: 'not_ready', service: 'analytics-engine' })
  }
})

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'analytics-engine', uptime: process.uptime() })
})

// ─── Start server ─────────────────────────────────────────────────────────────

let httpServer: import('http').Server | undefined

const PORT = process.env.PORT ?? 3007

if (process.env.NODE_ENV !== 'test') {
  httpServer = app.listen(PORT, () => {
    logger.info(`[analytics-engine] listening on port ${PORT}`)
  })

  initializeMessageBus().catch((err) => {
    logger.error(
      { err: err instanceof Error ? err : new Error(String(err)) },
      '[analytics-engine] failed to start message bus consumer',
    )
  })
}

export { app }

// ─── Graceful shutdown ─────────────────────────────────────────────────────
// Cloud Run sends SIGTERM before killing the instance. Stop accepting
// requests, release the DB pool, then exit (forced after 10s).
if (process.env.NODE_ENV !== 'test') {
  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`[${signal}] received, shutting down`)
    const forceExit = setTimeout(() => process.exit(1), 10_000)
    forceExit.unref()

    try {
      await disconnect()
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err : new Error(String(err)) },
        '[shutdown] failed to drain message bus',
      )
    }
    await closeHealthRedis().catch(() => undefined)

    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()))
    }
    try {
      await closePool()
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err : new Error(String(err)) },
        '[shutdown] failed to close resources',
      )
    }
    process.exit(0)
  }

  process.once('SIGTERM', () => void shutdown('SIGTERM'))
  process.once('SIGINT', () => void shutdown('SIGINT'))
}

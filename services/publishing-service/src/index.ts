import { createLogger, requestIdMiddleware } from '@postpilot/logger'
const logger = createLogger('publishing-service')

// Publishing Service — Express HTTP server
// Manages scheduled posts, batch operations, and dispatches to platform adapters.

import express, { type Express } from 'express'
import type { Request, Response } from 'express'
import type { PostStatus } from '@postpilot/types'
import {
  insertPost,
  getPostById,
  getPostsByCreator,
  retryPost,
  updatePostStatus,
  insertCaption,
  getChannelById,
  insertBatch,
  getBatchById,
  insertAbTest,
  getAbTestById,
  getAbTestsByCreator,
  setAbTestWinner,
  pingDatabase,
  closePool,
} from './db.js'
import { pingRedis, closeHealthRedis } from '@postpilot/queue'
import { publishEvent, subscribe, startConsuming, disconnect } from './messageBus.js'
import { startSchedulerLoop, handleTargetingReady } from './scheduler.js'
import { registerBatchClient } from './batchBroadcast.js'
import type { TargetingReadyEvent } from '@postpilot/events'

const app: Express = express()
app.use(express.json())
app.use(requestIdMiddleware(logger))

// ─── SSE: in-memory subscriber map ────────────────────────────────────────
// Subscriber management is handled by batchBroadcast.ts

// ─── POST /posts — create a scheduled post ─────────────────────────────────

app.post('/posts', async (req: Request, res: Response) => {
  const {
    creator_id,
    channel_id,
    scheduled_at,
    asset_id,
    clip_id,
    caption_id,
    caption,
    batch_id,
    ab_test_id,
    variant_label,
  } = req.body as Record<string, unknown>

  // The gateway forwards the authenticated creator id; body is a fallback for
  // direct/internal calls.
  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (typeof resolvedCreatorId !== 'string' || !resolvedCreatorId) {
    return res.status(422).json({ error: 'creator_id is required' })
  }
  if (typeof channel_id !== 'string' || !channel_id) {
    return res.status(422).json({ error: 'channel_id is required' })
  }
  if (typeof scheduled_at !== 'string' || !scheduled_at) {
    return res.status(422).json({ error: 'scheduled_at is required' })
  }

  const scheduledDate = new Date(scheduled_at)
  if (isNaN(scheduledDate.getTime())) {
    return res.status(422).json({ error: 'scheduled_at must be a valid ISO date' })
  }

  const now = new Date()
  const maxDate = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)

  if (scheduledDate <= now) {
    return res.status(422).json({ error: 'scheduled_at must be in the future' })
  }
  if (scheduledDate > maxDate) {
    return res.status(422).json({ error: 'scheduled_at must be within 90 days from now' })
  }

  const id = crypto.randomUUID()
  const nowTs = new Date()

  // If caption text was provided, persist it and link it to the post.
  let resolvedCaptionId = typeof caption_id === 'string' ? caption_id : undefined
  if (
    !resolvedCaptionId &&
    typeof caption === 'string' &&
    caption.trim().length > 0 &&
    typeof asset_id === 'string' &&
    asset_id
  ) {
    const channel = await getChannelById(channel_id as string)
    if (channel) {
      const text = caption.trim()
      const captionRow = await insertCaption({
        id: crypto.randomUUID(),
        asset_id,
        platform: channel.platform,
        text,
        character_count: text.length,
        hashtags: Array.from(text.matchAll(/#(\w+)/g)).map((m) => m[1]),
        created_at: nowTs,
      })
      resolvedCaptionId = captionRow.id
    }
  }

  const post = await insertPost({
    id,
    creator_id: resolvedCreatorId,
    channel_id: channel_id as string,
    asset_id: typeof asset_id === 'string' ? asset_id : undefined,
    clip_id: typeof clip_id === 'string' ? clip_id : undefined,
    caption_id: resolvedCaptionId,
    batch_id: typeof batch_id === 'string' ? batch_id : undefined,
    ab_test_id: typeof ab_test_id === 'string' ? ab_test_id : undefined,
    variant_label: typeof variant_label === 'string' ? variant_label : undefined,
    scheduled_at: scheduledDate,
    status: 'scheduled',
    retry_count: 0,
    created_at: nowTs,
    updated_at: nowTs,
  })

  await publishEvent({
    eventId: crypto.randomUUID(),
    occurredAt: nowTs.toISOString(),
    type: 'post.scheduled',
    payload: {
      postId: post.id,
      channelId: post.channel_id,
      scheduledAt: post.scheduled_at.toISOString(),
    },
  })

  logger.info(`[publishing-service] post created: ${post.id}`)
  return res.status(201).json(post)
})

// ─── POST /batches — create a batch of posts ───────────────────────────────

app.post('/batches', async (req: Request, res: Response) => {
  const { creator_id, name, post_ids } = req.body as Record<string, unknown>

  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (typeof resolvedCreatorId !== 'string' || !resolvedCreatorId) {
    return res.status(422).json({ error: 'creator_id is required' })
  }
  if (typeof name !== 'string' || !name) {
    return res.status(422).json({ error: 'name is required' })
  }
  if (!Array.isArray(post_ids)) {
    return res.status(422).json({ error: 'post_ids must be an array' })
  }
  if (post_ids.length < 1 || post_ids.length > 50) {
    return res.status(422).json({ error: 'post_ids must contain between 1 and 50 entries' })
  }

  const id = crypto.randomUUID()
  const nowTs = new Date()

  const batch = await insertBatch({
    id,
    creator_id: resolvedCreatorId,
    name: name as string,
    post_ids: post_ids as string[],
    status: 'scheduled',
    created_at: nowTs,
    updated_at: nowTs,
  })

  logger.info(`[publishing-service] batch created: ${batch.id}`)
  return res.status(201).json(batch)
})

// ─── GET /posts?creator_id=&status= — list a creator's posts ────────────────

app.get('/posts', async (req: Request, res: Response) => {
  const { creator_id, status } = req.query as Record<string, string | undefined>

  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (typeof resolvedCreatorId !== 'string' || !resolvedCreatorId) {
    return res.status(422).json({ error: 'creator_id is required' })
  }

  const posts = await getPostsByCreator(resolvedCreatorId, status as PostStatus | undefined)
  return res.status(200).json(posts)
})

// ─── GET /posts/:id ────────────────────────────────────────────────────────

app.get('/posts/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  const post = await getPostById(id)
  if (!post) {
    return res.status(404).json({ error: 'Post not found' })
  }
  return res.status(200).json(post)
})

// ─── GET /batches/:id ──────────────────────────────────────────────────────

app.get('/batches/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  const batch = await getBatchById(id)
  if (!batch) {
    return res.status(404).json({ error: 'Batch not found' })
  }
  return res.status(200).json(batch)
})

// ─── PATCH /posts/:id — cancel or reschedule ───────────────────────────────

app.patch('/posts/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  const { action, scheduled_at } = req.body as Record<string, unknown>

  const post = await getPostById(id)
  if (!post) {
    return res.status(404).json({ error: 'Post not found' })
  }

  const cancellableStatuses: PostStatus[] = ['draft', 'scheduled']
  const nonCancellableStatuses: PostStatus[] = ['publishing', 'published', 'failed', 'cancelled']

  if (nonCancellableStatuses.includes(post.status)) {
    return res.status(409).json({
      error: `Cannot modify post with status '${post.status}'`,
    })
  }

  if (!cancellableStatuses.includes(post.status)) {
    return res.status(409).json({ error: `Cannot modify post with status '${post.status}'` })
  }

  if (action === 'cancel') {
    await updatePostStatus(id, 'cancelled')
    const updated = await getPostById(id)
    return res.status(200).json(updated)
  }

  if (action === 'reschedule') {
    if (typeof scheduled_at !== 'string' || !scheduled_at) {
      return res.status(422).json({ error: 'scheduled_at is required for reschedule' })
    }

    const newDate = new Date(scheduled_at)
    if (isNaN(newDate.getTime())) {
      return res.status(422).json({ error: 'scheduled_at must be a valid ISO date' })
    }

    const now = new Date()
    const maxDate = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)

    if (newDate <= now) {
      return res.status(422).json({ error: 'scheduled_at must be in the future' })
    }
    if (newDate > maxDate) {
      return res.status(422).json({ error: 'scheduled_at must be within 90 days from now' })
    }

    await updatePostStatus(id, 'scheduled', { scheduled_at: newDate })
    const updated = await getPostById(id)
    return res.status(200).json(updated)
  }

  return res.status(422).json({ error: "action must be 'cancel' or 'reschedule'" })
})

// ─── POST /posts/:id/retry — retry a failed post ─────────────────────────────

app.post('/posts/:id/retry', async (req: Request, res: Response) => {
  const { id } = req.params

  const post = await getPostById(id)
  if (!post) {
    return res.status(404).json({ error: 'Post not found' })
  }
  if (post.status !== 'failed') {
    return res.status(409).json({ error: `Cannot retry post with status '${post.status}'` })
  }

  const retried = await retryPost(id)
  if (!retried) {
    return res.status(409).json({ error: 'Post could not be retried' })
  }

  logger.info(`[publishing-service] post requeued for retry: ${id}`)
  return res.status(200).json(retried)
})

// ─── GET /batches/:id/stream — SSE endpoint ────────────────────────────────

app.get('/batches/:id/stream', (req: Request, res: Response) => {
  const { id } = req.params

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()

  // Register client — returns cleanup function for disconnect
  const cleanup = registerBatchClient(id, res)

  logger.info(`[publishing-service] SSE client connected for batch ${id}`)

  // Heartbeat every 15 seconds
  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n')
  }, 15_000)

  // Cleanup on disconnect
  req.on('close', () => {
    clearInterval(heartbeat)
    cleanup()
    logger.info(`[publishing-service] SSE client disconnected for batch ${id}`)
  })
})

// ─── Message bus consumer ─────────────────────────────────────────────────
// Consumes targeting.ready to auto-reschedule posts into recommended slots.

async function initializeMessageBus(): Promise<void> {
  await startConsuming()
  subscribe<TargetingReadyEvent>('targeting.ready', handleTargetingReady)
}

// ─── Health check ─────────────────────────────────────────────────────────

// ─── Readiness check ─────────────────────────────────────────────────────
// Verifies the service can reach its database (Cloud Run readiness probe).
// ─── A/B tests ──────────────────────────────────────────────────────────────

app.post('/ab-tests', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const { creator_id, name } = req.body as Record<string, unknown>
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (typeof creatorId !== 'string' || !creatorId) {
    return res.status(422).json({ error: 'creator_id is required' })
  }
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(422).json({ error: 'name is required' })
  }

  const test = await insertAbTest({ creatorId, name: name.trim() })
  return res.status(201).json(test)
})

app.get('/ab-tests', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const queryCreatorId = (req.query as Record<string, string | undefined>).creator_id
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : queryCreatorId

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })
  return res.status(200).json(await getAbTestsByCreator(creatorId))
})

app.get('/ab-tests/:id', async (req: Request, res: Response) => {
  const test = await getAbTestById(req.params.id)
  if (!test) return res.status(404).json({ error: 'A/B test not found' })

  const headerCreatorId = req.headers['x-creator-id']
  if (typeof headerCreatorId === 'string' && headerCreatorId && test.creator_id !== headerCreatorId) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  return res.status(200).json(test)
})

app.patch('/ab-tests/:id', async (req: Request, res: Response) => {
  const test = await getAbTestById(req.params.id)
  if (!test) return res.status(404).json({ error: 'A/B test not found' })

  const headerCreatorId = req.headers['x-creator-id']
  if (typeof headerCreatorId === 'string' && headerCreatorId && test.creator_id !== headerCreatorId) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const { winner_variant } = req.body as Record<string, unknown>
  if (typeof winner_variant !== 'string' || !winner_variant) {
    return res.status(422).json({ error: 'winner_variant is required' })
  }

  await setAbTestWinner(req.params.id, winner_variant)
  return res.status(200).json({ ok: true })
})

app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pingDatabase()
    await pingRedis()
    res.json({ status: 'ready', service: 'publishing-service' })
  } catch {
    res.status(503).json({ status: 'not_ready', service: 'publishing-service' })
  }
})

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'publishing-service', uptime: process.uptime() })
})

// ─── Start server ──────────────────────────────────────────────────────────

let httpServer: import('http').Server | undefined

const PORT = process.env.PORT ?? 3005

if (process.env.NODE_ENV !== 'test') {
  httpServer = app.listen(PORT, () => {
    logger.info(`[publishing-service] listening on port ${PORT}`)
  })
  startSchedulerLoop()

  initializeMessageBus().catch((err) => {
    logger.error(
      { err: err instanceof Error ? err : new Error(String(err)) },
      '[publishing-service] failed to start message bus consumer',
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

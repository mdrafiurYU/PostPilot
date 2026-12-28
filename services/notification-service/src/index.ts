import { createLogger, requestIdMiddleware } from '@postpilot/logger'
const logger = createLogger('notification-service')

// Notification Service — Express HTTP server + WebSocket
// Consumes message bus events and delivers in-app, push, and email notifications.
// Requirements: 1.7, 4.5, 6.4, 7.10

import http from 'http'
import express, { type Express, type Request, type Response } from 'express'
import { attachWebSocketServer } from './websocket.js'
import {
  getNotificationsByCreator,
  markNotificationRead,
  markAllNotificationsRead,
  getNotificationPreferences,
  upsertNotificationPreferences,
  getCreatorIdForPost,
  getCreatorIdForAsset,
  pingDatabase,
  closePool,
} from './db.js'
import { pingRedis, closeHealthRedis } from '@postpilot/queue'
import {
  handleAssetAdapted,
  handlePostPublished,
  handlePostFailed,
  handleApprovalResponded,
  handleQualityShortfall,
  handleTokenExpired,
} from './notificationRouter.js'
import { subscribe, startConsuming, disconnect } from './messageBus.js'
import type {
  AssetAdaptedEvent,
  PostPublishedEvent,
  PostFailedEvent,
  ApprovalRespondedEvent,
  AssetQualityShortfallEvent,
  ChannelTokenExpiredEvent,
  PostPilotEvent,
} from '@postpilot/events'

const app: Express = express()
app.use(express.json())
app.use(requestIdMiddleware(logger))

// ─── REST: in-app notification endpoints ──────────────────────────────────

/** GET /notifications?creatorId= — list notifications for a creator */
app.get('/notifications', async (req: Request, res: Response) => {
  const { creatorId } = req.query

  // The gateway forwards the authenticated creator id; query is a fallback.
  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId
      ? headerCreatorId
      : typeof creatorId === 'string'
        ? creatorId
        : undefined

  if (!resolvedCreatorId) {
    return res.status(422).json({ error: 'creatorId query param is required' })
  }
  const notifications = await getNotificationsByCreator(resolvedCreatorId)
  return res.status(200).json(notifications)
})

/** PATCH /notifications/read-all?creatorId= — mark every notification as read */
app.patch('/notifications/read-all', async (req: Request, res: Response) => {
  const { creatorId } = req.query

  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId
      ? headerCreatorId
      : typeof creatorId === 'string'
        ? creatorId
        : undefined

  if (!resolvedCreatorId) {
    return res.status(422).json({ error: 'creatorId query param is required' })
  }

  const updated = await markAllNotificationsRead(resolvedCreatorId)
  return res.status(200).json({ updated })
})

/** PATCH /notifications/:id/read — mark a notification as read */
app.patch('/notifications/:id/read', async (req: Request, res: Response) => {
  const { id } = req.params
  await markNotificationRead(id)
  return res.status(204).send()
})

/** GET /notification-preferences?creatorId= */
app.get('/notification-preferences', async (req: Request, res: Response) => {
  const { creatorId } = req.query
  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId
      ? headerCreatorId
      : typeof creatorId === 'string'
        ? creatorId
        : undefined

  if (!resolvedCreatorId) {
    return res.status(422).json({ error: 'creatorId query param is required' })
  }
  return res.status(200).json(await getNotificationPreferences(resolvedCreatorId))
})

/** PUT /notification-preferences */
app.put('/notification-preferences', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const body = req.body as {
    creator_id?: string
    in_app?: boolean
    push?: boolean
    email?: boolean
    muted_types?: string[]
  }
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId
      ? headerCreatorId
      : body.creator_id

  if (!creatorId) {
    return res.status(422).json({ error: 'creator_id is required' })
  }

  const VALID_TYPES = new Set([
    'asset_ready',
    'post_published',
    'post_failed',
    'quality_shortfall',
    'reauth_required',
    'approval_responded',
  ])
  const mutedTypes = Array.isArray(body.muted_types)
    ? body.muted_types.filter((t) => VALID_TYPES.has(t))
    : []

  const saved = await upsertNotificationPreferences({
    creator_id: creatorId,
    in_app: body.in_app ?? true,
    push: body.push ?? true,
    email: body.email ?? true,
    muted_types: mutedTypes as never[],
  })

  return res.status(200).json(saved)
})

// ─── Internal: event ingestion endpoint (called by message bus consumer) ──

/**
 * POST /internal/events — receive a PostPilot event and route it.
 * In production this is replaced by a Kafka/SQS consumer (task 15).
 * The creatorId for post.published / post.failed / asset.quality_shortfall
 * must be resolved by the caller (e.g. API Gateway or message bus consumer).
 */
app.post('/internal/events', async (req: Request, res: Response) => {
  const event = req.body as PostPilotEvent & { creatorId?: string }

  try {
    switch (event.type) {
      case 'asset.adapted': {
        const creatorId =
          event.creatorId ?? (await getCreatorIdForAsset((event as AssetAdaptedEvent).payload.assetId))
        if (!creatorId) return res.status(422).json({ error: 'creatorId could not be resolved' })
        await handleAssetAdapted(event as AssetAdaptedEvent, creatorId)
        break
      }
      case 'post.published':
        if (!event.creatorId)
          return res.status(422).json({ error: 'creatorId required for post.published' })
        await handlePostPublished(event as PostPublishedEvent, event.creatorId)
        break
      case 'post.failed':
        if (!event.creatorId)
          return res.status(422).json({ error: 'creatorId required for post.failed' })
        await handlePostFailed(event as PostFailedEvent, event.creatorId)
        break
      case 'approval.responded': {
        const approvalEvent = event as ApprovalRespondedEvent
        const creatorId = event.creatorId ?? approvalEvent.payload.creatorId
        if (!creatorId)
          return res.status(422).json({ error: 'creatorId required for approval.responded' })
        await handleApprovalResponded(approvalEvent, creatorId)
        break
      }
      case 'asset.quality_shortfall':
        if (!event.creatorId)
          return res.status(422).json({ error: 'creatorId required for asset.quality_shortfall' })
        await handleQualityShortfall(event as AssetQualityShortfallEvent, event.creatorId)
        break
      case 'channel.token_expired':
        await handleTokenExpired(event as ChannelTokenExpiredEvent)
        break
      default:
        // Ignore unhandled event types
        break
    }
    return res.status(204).send()
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err : new Error(String(err)) },
      '[notification-service] event handling error',
    )
    return res.status(500).json({ error: 'Internal error processing event' })
  }
})

// ─── Message bus consumer ─────────────────────────────────────────────────
// Resolves the owning creator for events that don't carry creatorId.

async function initializeMessageBus(): Promise<void> {
  await startConsuming()

  subscribe<PostPublishedEvent>('post.published', async (event) => {
    const creatorId = await getCreatorIdForPost(event.payload.postId)
    if (!creatorId) return
    await handlePostPublished(event, creatorId)
  })

  subscribe<PostFailedEvent>('post.failed', async (event) => {
    const creatorId = await getCreatorIdForPost(event.payload.postId)
    if (!creatorId) return
    await handlePostFailed(event, creatorId)
  })

  subscribe<ApprovalRespondedEvent>('approval.responded', async (event) => {
    await handleApprovalResponded(event, event.payload.creatorId)
  })

  subscribe<AssetQualityShortfallEvent>('asset.quality_shortfall', async (event) => {
    const creatorId = await getCreatorIdForAsset(event.payload.assetId)
    if (!creatorId) return
    await handleQualityShortfall(event, creatorId)
  })

  subscribe<AssetAdaptedEvent>('asset.adapted', async (event) => {
    const creatorId = await getCreatorIdForAsset(event.payload.assetId)
    if (!creatorId) return
    await handleAssetAdapted(event, creatorId)
  })

  subscribe<ChannelTokenExpiredEvent>('channel.token_expired', handleTokenExpired)
}

// ─── Health check ─────────────────────────────────────────────────────────

// ─── Readiness check ─────────────────────────────────────────────────────
// Verifies the service can reach its database (Cloud Run readiness probe).
app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pingDatabase()
    await pingRedis()
    res.json({ status: 'ready', service: 'notification-service' })
  } catch {
    res.status(503).json({ status: 'not_ready', service: 'notification-service' })
  }
})

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'notification-service', uptime: process.uptime() })
})

// ─── Start server ──────────────────────────────────────────────────────────

let httpServer: import('http').Server | undefined

const PORT = process.env.PORT ?? 3008

if (process.env.NODE_ENV !== 'test') {
  const server = http.createServer(app)
  attachWebSocketServer(server)
  httpServer = server.listen(PORT, () => {
    logger.info(`[notification-service] listening on port ${PORT}`)
  })

  initializeMessageBus().catch((err) => {
    logger.error(
      { err: err instanceof Error ? err : new Error(String(err)) },
      '[notification-service] failed to start message bus consumer',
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

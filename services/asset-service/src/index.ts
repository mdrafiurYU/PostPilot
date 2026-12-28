import { createLogger, requestIdMiddleware } from '@postpilot/logger'
const logger = createLogger('asset-service')

// Asset Service — Express HTTP server

import express, { Express } from 'express'
import type { Request, Response } from 'express'
import type { AssetStatus } from '@postpilot/types'
import { validateUpload } from './validation.js'
import {
  insertAsset,
  getAssetById,
  getAssetsByCreator,
  countAssetsByCreator,
  updateAssetStatus,
  getAdaptationsByAssetId,
  getClipsByAssetId,
  getApprovalMediaByToken,
  softDeleteAsset,
  pingDatabase,
  closePool,
} from './db.js'
import { pingRedis, closeHealthRedis } from '@postpilot/queue'
import { generatePresignedUploadUrl, deleteGcsObject, generatePresignedDownloadUrl } from './gcs.js'
import { publishEvent, disconnect } from './messageBus.js'

const app: Express = express()
app.use(express.json())
app.use(requestIdMiddleware(logger))

const CONTENT_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
}

// POST /assets — initiate an asset upload
app.post('/assets', async (req: Request, res: Response) => {
  const { filename, file_size_bytes, creator_id } = req.body as {
    filename?: unknown
    file_size_bytes?: unknown
    creator_id?: unknown
  }

  // The gateway authenticates the caller and forwards their id; fall back to
  // the body only for direct/internal calls.
  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (typeof filename !== 'string' || !filename) {
    return res
      .status(422)
      .json({ errors: [{ field: 'filename', message: 'filename is required' }] })
  }
  if (typeof file_size_bytes !== 'number' || file_size_bytes <= 0) {
    return res
      .status(422)
      .json({
        errors: [
          { field: 'file_size_bytes', message: 'file_size_bytes must be a positive number' },
        ],
      })
  }
  if (typeof resolvedCreatorId !== 'string' || !resolvedCreatorId) {
    return res
      .status(422)
      .json({ errors: [{ field: 'creator_id', message: 'creator_id is required' }] })
  }

  const validation = validateUpload(filename, file_size_bytes)
  if (!validation.valid) {
    return res.status(422).json({ errors: validation.errors })
  }

  const id = crypto.randomUUID()
  const s3Key = `assets/${id}/original/${filename}`
  const contentType = CONTENT_TYPES[validation.format]
  const now = new Date()

  const uploadUrl = await generatePresignedUploadUrl(s3Key, contentType, 3600)

  const asset = await insertAsset({
    id,
    creator_id: resolvedCreatorId,
    filename,
    media_type: validation.mediaType,
    format: validation.format,
    file_size_bytes,
    s3_key: s3Key,
    status: 'uploading',
    created_at: now,
    updated_at: now,
  })

  return res.status(201).json({ asset, uploadUrl })
})

// POST /assets/:id/confirm — confirm upload complete and emit event
app.post('/assets/:id/confirm', async (req: Request, res: Response) => {
  const { id } = req.params

  const asset = await getAssetById(id)
  if (!asset) {
    return res.status(404).json({ error: 'Asset not found' })
  }

  if (asset.status !== 'uploading') {
    return res.status(409).json({ error: 'Asset is not in uploading state' })
  }

  await updateAssetStatus(id, 'uploaded')

  await publishEvent({
    eventId: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    type: 'asset.uploaded',
    payload: {
      assetId: asset.id,
      creatorId: asset.creator_id,
      s3Key: asset.s3_key,
      mediaType: asset.media_type,
      format: asset.format,
      fileSizeBytes: asset.file_size_bytes,
    },
  })

  return res.status(200).json({ success: true })
})

// GET /assets?creator_id=&limit=&offset=&status=&media_type=&q= — paginated list
app.get('/assets', async (req: Request, res: Response) => {
  const { creator_id, limit, offset, status, media_type, q } = req.query as Record<
    string,
    string | undefined
  >

  const headerCreatorId = req.headers['x-creator-id']
  const resolvedCreatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (typeof resolvedCreatorId !== 'string' || !resolvedCreatorId) {
    return res.status(422).json({ error: 'creator_id is required' })
  }

  const parsedLimit = limit ? Math.min(Math.max(parseInt(limit, 10) || 100, 1), 200) : 100
  const parsedOffset = offset ? Math.max(parseInt(offset, 10) || 0, 0) : 0

  const filters = {
    status: status as AssetStatus | undefined,
    mediaType: media_type as 'video' | 'image' | undefined,
    q: q?.trim() || undefined,
  }

  const [assets, total] = await Promise.all([
    getAssetsByCreator(resolvedCreatorId, parsedLimit, parsedOffset, filters),
    countAssetsByCreator(resolvedCreatorId, filters),
  ])

  return res.status(200).json({ assets, total, limit: parsedLimit, offset: parsedOffset })
})

// GET /assets/:id — return asset metadata and current status
app.get('/assets/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  const asset = await getAssetById(id)
  if (!asset) {
    return res.status(404).json({ error: 'Asset not found' })
  }
  return res.status(200).json(asset)
})

// GET /assets/:id/adaptations — list all adaptations for the asset
app.get('/assets/:id/adaptations', async (req: Request, res: Response) => {
  const { id } = req.params
  const asset = await getAssetById(id)
  if (!asset) {
    return res.status(404).json({ error: 'Asset not found' })
  }
  const adaptations = await getAdaptationsByAssetId(id)

  // Attach short-lived signed URLs so the web app can play/preview the media.
  const withUrls = await Promise.all(
    adaptations.map(async (adaptation) => {
      if (adaptation.status !== 'ready') return adaptation
      try {
        const url = await generatePresignedDownloadUrl(adaptation.s3_key)
        return { ...adaptation, url }
      } catch (err) {
        logger.error(
          { err: err instanceof Error ? err : new Error(String(err)) },
          '[asset-service] failed to sign adaptation URL',
        )
        return adaptation
      }
    }),
  )

  return res.status(200).json({ adaptations: withUrls })
})

// GET /assets/:id/clips — clips, captions and subtitles from the repurposing engine
app.get('/assets/:id/clips', async (req: Request, res: Response) => {
  const { id } = req.params
  const asset = await getAssetById(id)
  if (!asset) {
    return res.status(404).json({ error: 'Asset not found' })
  }

  const clips = await getClipsByAssetId(id)

  const withUrls = await Promise.all(
    clips.map(async (clip) => {
      let url: string | undefined
      let subtitlesUrl: string | undefined

      try {
        url = await generatePresignedDownloadUrl(clip.s3_key)
      } catch (err) {
        logger.error(
          { err: err instanceof Error ? err : new Error(String(err)) },
          '[asset-service] failed to sign clip URL',
        )
      }

      if (clip.subtitles_s3_key) {
        try {
          subtitlesUrl = await generatePresignedDownloadUrl(clip.subtitles_s3_key)
        } catch (err) {
          logger.error(
            { err: err instanceof Error ? err : new Error(String(err)) },
            '[asset-service] failed to sign subtitles URL',
          )
        }
      }

      return { ...clip, url, subtitles_url: subtitlesUrl }
    }),
  )

  return res.status(200).json({ clips: withUrls })
})

// GET /public/media/approvals/:token — public client-approval media preview.
// The approval token is the capability; only the media tied to that approval
// is exposed, through a short-lived signed URL.
app.get('/public/media/approvals/:token', async (req: Request, res: Response) => {
  const media = await getApprovalMediaByToken(req.params.token)
  if (!media) {
    return res.status(404).json({ error: 'Media not found' })
  }

  try {
    const url = await generatePresignedDownloadUrl(media.s3_key)
    res.set('Cache-Control', 'private, no-store')
    return res.status(200).json({
      url,
      media_type: media.media_type,
      format: media.format,
      filename: media.filename,
    })
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err : new Error(String(err)) },
      '[asset-service] failed to sign approval media URL',
    )
    return res.status(502).json({ error: 'Could not generate media preview' })
  }
})

// DELETE /assets/:id — soft-delete asset and all derived GCS objects
app.delete('/assets/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  const asset = await getAssetById(id)
  if (!asset) {
    return res.status(404).json({ error: 'Asset not found' })
  }

  await softDeleteAsset(id)
  await deleteGcsObject(asset.s3_key)

  const adaptations = await getAdaptationsByAssetId(id)
  for (const adaptation of adaptations) {
    try {
      await deleteGcsObject(adaptation.s3_key)
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err : new Error(String(err)) },
        '[asset-service] failed to delete GCS object',
      )
    }
  }

  return res.status(204).send()
})

// ─── Local GCS stub (development / E2E) ────────────────────────────────────
// Accepts direct uploads when STUB_GCS is active so the upload flow can run
// without cloud credentials. Mirrors the CORS behaviour of a GCS bucket.
function setStubCors(res: Response): void {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Methods', 'PUT, GET, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Content-Type')
}

app.options('/_stub/gcs/*', (_req: Request, res: Response) => {
  setStubCors(res)
  res.status(204).end()
})

app.put('/_stub/gcs/*', (req: Request, res: Response) => {
  setStubCors(res)
  req.on('data', () => undefined)
  req.on('end', () => res.status(200).end())
})

app.get('/_stub/gcs/*', (_req: Request, res: Response) => {
  setStubCors(res)
  res.status(204).end()
})

// ─── Health check ─────────────────────────────────────────────────────────
// ─── Readiness check ─────────────────────────────────────────────────────
// Verifies the service can reach its database (Cloud Run readiness probe).
app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pingDatabase()
    await pingRedis()
    res.json({ status: 'ready', service: 'asset-service' })
  } catch {
    res.status(503).json({ status: 'not_ready', service: 'asset-service' })
  }
})

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'asset-service', uptime: process.uptime() })
})

let httpServer: import('http').Server | undefined

const PORT = process.env.PORT ?? 3001

if (process.env.NODE_ENV !== 'test') {
  httpServer = app.listen(PORT, () => {
    logger.info(`[asset-service] listening on port ${PORT}`)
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

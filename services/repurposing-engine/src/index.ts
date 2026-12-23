import { createLogger } from '@postpilot/logger'
const logger = createLogger('repurposing-engine')

// Repurposing Engine
// Consumes asset.adapted events; transcribes audio, extracts clips, generates captions, emits asset.repurposed.

import { randomUUID } from 'crypto'
import express, { type Express, type Request, type Response } from 'express'
import type { AssetAdaptedEvent, AssetRepurposedEvent } from '@postpilot/events'
import type { Clip } from '@postpilot/types'
import { subscribe, publishEvent, startConsuming, disconnect } from './messageBus.js'
import { transcribeAudio, generateSubtitleFile, uploadSubtitles } from './transcription.js'
import { insertClip, updateClipSubtitlesKey, getClipsByAssetId, pingDatabase,
  closePool,
} from './db.js'
import { pingRedis, closeHealthRedis } from '@postpilot/queue'
import {
  detectScenes,
  scoreSegments,
  selectClips,
  extractClip,
  canExtractClips,
} from './sceneDetection.js'
import { generateCaptionsForClip } from './captionGeneration.js'
import { fetchSourceText, generateSourceDrafts } from './sourceImport.js'

const MIN_DURATION_FOR_CLIPS = 60 // seconds — only extract clips from videos longer than this
const MIN_CLIPS = 3
const MAX_CLIPS = 10
const MIN_CLIP_DURATION = 15 // seconds
const MAX_CLIP_DURATION = 90 // seconds

/**
 * Run `fn` over items with at most `limit` promises in flight.
 * Results are returned in input order.
 */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0

  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index], index)
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return results
}

async function handleAssetAdapted(event: AssetAdaptedEvent): Promise<void> {

  const { assetId, adaptations } = event.payload

  logger.info(`[repurposing-engine] processing asset.adapted for asset ${assetId}`)

  // Only process video assets (adaptations will have video codecs)
  const videoAdaptations = adaptations.filter(
    (a) => a.codec === 'h264' || a.codec === 'h265' || a.codec === 'av1',
  )

  if (videoAdaptations.length === 0) {
    logger.info(`[repurposing-engine] no video adaptations for asset ${assetId}, skipping`)
    return
  }

  const sourceAdaptation = videoAdaptations[0]
  logger.info(`[repurposing-engine] processing asset.adapted for asset ${assetId}`)

  try {
    // 1. Transcribe audio
    const transcription = await transcribeAudio(sourceAdaptation.s3_key, assetId)
    logger.info(
      `[repurposing-engine] transcription complete: "${transcription.text.slice(0, 80)}..."`,
    )

    // 2. Generate SRT subtitle file and upload to S3
    const srtContent = generateSubtitleFile(transcription, 'srt')
    const subtitlesS3Key = await uploadSubtitles(srtContent, assetId, 'srt')

    // 3. Scene detection and clip extraction (only for videos > 60s)
    const durationSeconds = sourceAdaptation.format_variant
      ? parseFloat(sourceAdaptation.format_variant) || 120
      : 120 // default assumption when duration is unknown

    const persistedClips: Clip[] = []

    if (durationSeconds > MIN_DURATION_FOR_CLIPS) {
      const candidates = await detectScenes(sourceAdaptation.s3_key, durationSeconds)
      const scored = scoreSegments(candidates, transcription.segments)
      const selected = selectClips(
        scored,
        MIN_CLIPS,
        MAX_CLIPS,
        MIN_CLIP_DURATION,
        MAX_CLIP_DURATION,
      )

      if (!canExtractClips(scored)) {
        logger.warn(
          `[repurposing-engine] asset ${assetId} is silent and static — no clips extracted`,
        )
      } else {
        // Extract and persist each selected clip with bounded concurrency:
        // FFmpeg is CPU-heavy, so don't run all clips at once.
        const clipConcurrency = Math.max(
          1,
          parseInt(process.env.CLIP_CONCURRENCY ?? '2', 10) || 2,
        )
        const savedClips = await mapWithConcurrency(
          selected,
          clipConcurrency,
          async (candidate, i) => {
            const clipS3Key = await extractClip(sourceAdaptation.s3_key, assetId, candidate, i)

            const clip: Clip = {
              id: randomUUID(),
              asset_id: assetId,
              start_seconds: candidate.startSeconds,
              end_seconds: candidate.endSeconds,
              duration_seconds: candidate.endSeconds - candidate.startSeconds,
              engagement_score: candidate.engagementScore,
              s3_key: clipS3Key,
              subtitles_s3_key: subtitlesS3Key,
              captions: [],
              created_at: new Date(),
            }

            return insertClip(clip)
          },
        )
        persistedClips.push(...savedClips)

        logger.info(
          `[repurposing-engine] extracted ${persistedClips.length} clip(s) for asset ${assetId}`,
        )
      }
    } else {
      logger.info(
        `[repurposing-engine] asset ${assetId} is ${durationSeconds}s — skipping clip extraction (< ${MIN_DURATION_FOR_CLIPS}s)`,
      )
    }

    // 4. Update any pre-existing clips with the subtitles S3 key
    const existingClips = await getClipsByAssetId(assetId)
    const clipsNeedingSubtitles = existingClips.filter(
      (c) => !persistedClips.some((p) => p.id === c.id),
    )
    await Promise.all(
      clipsNeedingSubtitles.map((clip) => updateClipSubtitlesKey(clip.id, subtitlesS3Key)),
    )

    logger.info(`[repurposing-engine] subtitles stored at ${subtitlesS3Key} for asset ${assetId}`)

    // 5. Generate captions for each extracted clip (hashtags come from Targeting Engine later)
    const captionConcurrency = Math.max(
      1,
      parseInt(process.env.CAPTION_CONCURRENCY ?? '3', 10) || 3,
    )
    const captionLists = await mapWithConcurrency(
      persistedClips,
      captionConcurrency,
      (clip) => generateCaptionsForClip(clip, [], transcription.text),
    )
    const allCaptions = captionLists.flat()

    logger.info(
      `[repurposing-engine] generated ${allCaptions.length} caption(s) for asset ${assetId}`,
    )

    // 6. Emit asset.repurposed with persisted clips and all captions
    const repurposedEvent: AssetRepurposedEvent = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      type: 'asset.repurposed',
      payload: {
        assetId,
        clips: persistedClips,
        captions: allCaptions,
      },
    }
    await publishEvent(repurposedEvent)
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err : new Error(String(err)) },
      `[repurposing-engine] processing failed for asset ${assetId}`,
    )
  }
}

// ─── Cloud Run HTTP Health Server ───────────────────────────────────────────
const app: Express = express()
app.use(express.json({ limit: '1mb' }))

// ─── Universal input: URL or pasted text → platform drafts ────────────────
app.post('/sources/generate', async (req: Request, res: Response) => {
  const headerCreatorId = req.headers['x-creator-id']
  const { input_type, value, creator_id } = req.body as {
    input_type?: string
    value?: string
    creator_id?: string
  }
  const creatorId =
    typeof headerCreatorId === 'string' && headerCreatorId ? headerCreatorId : creator_id

  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })
  if (typeof value !== 'string' || value.trim().length < 20) {
    return res.status(422).json({ error: 'value must be at least 20 characters' })
  }
  if (input_type !== 'url' && input_type !== 'text') {
    return res.status(422).json({ error: 'input_type must be url or text' })
  }

  try {
    let title = ''
    let text = value.trim()

    if (input_type === 'url') {
      const source = await fetchSourceText(text)
      title = source.title
      text = source.text
      if (text.length < 50) {
        return res.status(422).json({ error: 'Could not extract enough text from that URL' })
      }
    }

    const result = await generateSourceDrafts({ title, text, creatorId })
    return res.status(200).json(result)
  } catch (err) {
    logger.error({ err }, 'source import failed')
    const message = err instanceof Error ? err.message : 'Source import failed'
    return res.status(502).json({ error: message })
  }
})

// ─── Readiness check ─────────────────────────────────────────────────────
// Verifies the service can reach its database (Cloud Run readiness probe).
app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pingDatabase()
    await pingRedis()
    res.json({ status: 'ready', service: 'repurposing-engine' })
  } catch {
    res.status(503).json({ status: 'not_ready', service: 'repurposing-engine' })
  }
})

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'repurposing-engine',
  })
})

let httpServer: import('http').Server | undefined

const PORT = Number(process.env.PORT || 8080)

if (process.env.NODE_ENV !== 'test') {
  httpServer = app.listen(PORT, () => {
    logger.info(`[repurposing-engine] health server listening on port ${PORT}`)
  })
}

// ─── Worker startup ─────────────────────────────────────────────────────────
async function startWorker(){
  try {
    await startConsuming()

    subscribe<AssetAdaptedEvent>(
      'asset.adapted',
      async(event)=>{
        await handleAssetAdapted(event)
      }
    )
    logger.info('[repurposing-engine] worker started')
  } catch(err) {
    logger.error(
      {
        err:
          err instanceof Error
          ? err
          : new Error(String(err))
      },
      '[repurposing-engine] startup failed'
    )
    process.exit(1)
  }
}

if(process.env.NODE_ENV !== 'test'){
  startWorker()
}

export { handleAssetAdapted, app, startWorker }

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

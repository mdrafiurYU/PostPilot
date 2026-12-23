// Database access for the Repurposing Engine

import { createPgPool } from '@postpilot/db'
import type { Clip, Caption } from '@postpilot/types'

const pool = createPgPool()

export async function insertClip(clip: Clip): Promise<Clip> {
  const result = await pool.query<Clip>(
    `INSERT INTO clips
      (id, asset_id, start_seconds, end_seconds, duration_seconds, engagement_score, s3_key, subtitles_s3_key, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      clip.id,
      clip.asset_id,
      clip.start_seconds,
      clip.end_seconds,
      clip.duration_seconds,
      clip.engagement_score,
      clip.s3_key,
      clip.subtitles_s3_key ?? null,
      clip.created_at,
    ],
  )
  return result.rows[0]
}

export async function getClipsByAssetId(assetId: string): Promise<Clip[]> {
  const result = await pool.query<Clip>(
    'SELECT * FROM clips WHERE asset_id = $1 ORDER BY start_seconds ASC',
    [assetId],
  )
  return result.rows
}

// ─── Brand voice ────────────────────────────────────────────────────────────

export interface BrandVoiceContext {
  tone: string
  description: string | null
  banned_words: string[]
  emoji_policy: string
  example_captions: string[]
}

export async function getCreatorIdByAssetId(assetId: string): Promise<string | null> {
  const result = await pool.query('SELECT creator_id FROM assets WHERE id = $1', [assetId])
  return (result.rows[0]?.creator_id as string | undefined) ?? null
}

export async function getBrandVoiceByCreator(
  creatorId: string,
): Promise<BrandVoiceContext | null> {
  const result = await pool.query(
    `SELECT tone, description, banned_words, emoji_policy, example_captions
     FROM brand_voices WHERE creator_id = $1`,
    [creatorId],
  )
  const row = result.rows[0]
  if (!row) return null

  return {
    tone: row.tone as string,
    description: (row.description as string | null) ?? null,
    banned_words: (row.banned_words as string[]) ?? [],
    emoji_policy: row.emoji_policy as string,
    example_captions: (row.example_captions as string[]) ?? [],
  }
}

export interface PerformanceMemoryContext {
  best_platform: string | null
  best_hour: number | null
  best_day: number | null
  avg_engagement_rate: number | null
  top_hashtags: string[]
  top_captions: string[]
}

export async function getPerformanceMemoryByCreator(
  creatorId: string,
): Promise<PerformanceMemoryContext | null> {
  const result = await pool.query(
    `SELECT best_platform, best_hour, best_day, avg_engagement_rate, top_hashtags, top_captions
     FROM creator_performance_profiles WHERE creator_id = $1`,
    [creatorId],
  )
  const row = result.rows[0]
  if (!row) return null

  return {
    best_platform: (row.best_platform as string | null) ?? null,
    best_hour: row.best_hour != null ? Number(row.best_hour) : null,
    best_day: row.best_day != null ? Number(row.best_day) : null,
    avg_engagement_rate:
      row.avg_engagement_rate != null ? Number(row.avg_engagement_rate) : null,
    top_hashtags: (row.top_hashtags as string[]) ?? [],
    top_captions: (row.top_captions as string[]) ?? [],
  }
}

export async function insertCaption(caption: Caption): Promise<Caption> {
  const result = await pool.query<Caption>(
    `INSERT INTO captions
      (id, clip_id, asset_id, platform, text, character_count, hashtags, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      caption.id,
      caption.clip_id ?? null,
      caption.asset_id,
      caption.platform,
      caption.text,
      caption.character_count,
      JSON.stringify(caption.hashtags),
      caption.created_at,
    ],
  )
  return result.rows[0]
}

export async function updateClipSubtitlesKey(
  clipId: string,
  subtitlesS3Key: string,
): Promise<void> {
  await pool.query('UPDATE clips SET subtitles_s3_key = $1 WHERE id = $2', [subtitlesS3Key, clipId])
}

// ─── Health / shutdown helpers ──────────────────────────────────────────────

/** Readiness probe: verifies the database connection works. */
export async function pingDatabase(): Promise<void> {
  await pool.query('SELECT 1')
}

/** Close the pool during graceful shutdown. */
export async function closePool(): Promise<void> {
  await pool.end()
}

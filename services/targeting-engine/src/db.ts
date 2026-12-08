// Database access for the Targeting Engine

import { Pool } from 'pg'
import type { Channel, HashtagSuggestion, Platform } from '@postpilot/types'

export interface PostRow {
  id: string
  channel_id: string
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.PGHOST,
  port: process.env.PGPORT ? parseInt(process.env.PGPORT, 10) : undefined,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  max: parseInt(process.env.PG_POOL_MAX ?? '10', 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000, // 10s for AWS RDS latency
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
})

export async function getChannel(channelId: string): Promise<Channel | null> {
  const result = await pool.query<Channel>(
    `SELECT id, creator_id, platform, platform_user_id, platform_username,
            token_vault_key, token_expires_at, status, post_count, created_at, updated_at
     FROM channels
     WHERE id = $1`,
    [channelId],
  )
  return result.rows[0] ?? null
}

export interface HashtagSuggestionRow {
  id: string
  post_id: string
  hashtag: string
  platform: Platform
  volume_tier: 'high' | 'mid' | 'niche'
  predicted_reach_score: number
  rank: number
  created_at: Date
}

export async function upsertHashtagSuggestions(
  postId: string,
  suggestions: HashtagSuggestion[],
): Promise<void> {
  // Delete existing suggestions for this post+platform combination
  if (suggestions.length === 0) return

  const platform = suggestions[0].platform

  await pool.query('DELETE FROM hashtag_suggestions WHERE post_id = $1 AND platform = $2', [
    postId,
    platform,
  ])

  // Single multi-row insert instead of one round trip per hashtag.
  await pool.query(
    `INSERT INTO hashtag_suggestions
       (id, post_id, hashtag, platform, volume_tier, predicted_reach_score, rank, created_at)
     SELECT gen_random_uuid(), $1, h.hashtag, h.platform, h.volume_tier,
            h.predicted_reach_score, h.rank, NOW()
     FROM unnest($2::text[], $3::text[], $4::text[], $5::numeric[], $6::int[])
       AS h(hashtag, platform, volume_tier, predicted_reach_score, rank)`,
    [
      postId,
      suggestions.map((s) => s.hashtag),
      suggestions.map((s) => s.platform),
      suggestions.map((s) => s.volume_tier),
      suggestions.map((s) => s.predicted_reach_score),
      suggestions.map((s) => s.rank),
    ],
  )
}

export async function getPost(postId: string): Promise<PostRow | null> {
  const result = await pool.query<PostRow>('SELECT id, channel_id FROM posts WHERE id = $1', [
    postId,
  ])
  return result.rows[0] ?? null
}

export async function getHashtagSuggestions(
  postId: string,
  platform: Platform,
): Promise<HashtagSuggestion[]> {
  const result = await pool.query<HashtagSuggestionRow>(
    `SELECT hashtag, platform, volume_tier, predicted_reach_score, rank
     FROM hashtag_suggestions
     WHERE post_id = $1 AND platform = $2
     ORDER BY predicted_reach_score DESC`,
    [postId, platform],
  )
  return result.rows.map((row) => ({
    hashtag: row.hashtag,
    platform: row.platform,
    volume_tier: row.volume_tier,
    predicted_reach_score: row.predicted_reach_score,
    rank: row.rank,
  }))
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

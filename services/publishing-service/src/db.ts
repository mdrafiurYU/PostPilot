// PostgreSQL client and data access functions for publishing-service

import { createPgPool } from '@postpilot/db'
import type { Post, PostStatus, Batch, Channel, Platform, Caption } from '@postpilot/types'

const pool = createPgPool()

function rowToPost(row: Record<string, unknown>): Post {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    channel_id: row.channel_id as string,
    asset_id: row.asset_id as string | undefined,
    clip_id: row.clip_id as string | undefined,
    caption_id: row.caption_id as string | undefined,
    batch_id: row.batch_id as string | undefined,
    ab_test_id: row.ab_test_id as string | undefined,
    variant_label: row.variant_label as string | undefined,
    scheduled_at: row.scheduled_at as Date,
    published_at: row.published_at as Date | undefined,
    platform_post_id: row.platform_post_id as string | undefined,
    status: row.status as PostStatus,
    retry_count: Number(row.retry_count),
    next_retry_at: (row.next_retry_at as Date | null) ?? null,
    last_error: row.last_error as string | undefined,
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

function rowToBatch(row: Record<string, unknown>): Batch {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    name: row.name as string,
    post_ids: row.post_ids as string[],
    status: row.status as Batch['status'],
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

function rowToChannel(row: Record<string, unknown>): Channel {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    platform: row.platform as Platform,
    platform_user_id: row.platform_user_id as string,
    platform_username: row.platform_username as string,
    token_vault_key: row.token_vault_key as string,
    token_expires_at: row.token_expires_at as Date,
    status: row.status as Channel['status'],
    post_count: Number(row.post_count),
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

// ─── Post functions ────────────────────────────────────────────────────────

export async function insertPost(post: Post): Promise<Post> {
  const result = await pool.query(
    `INSERT INTO posts
      (id, creator_id, channel_id, asset_id, clip_id, caption_id, batch_id,
       ab_test_id, variant_label,
       scheduled_at, published_at, platform_post_id, status, retry_count, next_retry_at,
       last_error, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     RETURNING *`,
    [
      post.id,
      post.creator_id,
      post.channel_id,
      post.asset_id ?? null,
      post.clip_id ?? null,
      post.caption_id ?? null,
      post.batch_id ?? null,
      post.ab_test_id ?? null,
      post.variant_label ?? null,
      post.scheduled_at,
      post.published_at ?? null,
      post.platform_post_id ?? null,
      post.status,
      post.retry_count,
      post.next_retry_at ?? null,
      post.last_error ?? null,
      post.created_at,
      post.updated_at,
    ],
  )
  return rowToPost(result.rows[0])
}

export async function getPostById(id: string): Promise<Post | null> {
  const result = await pool.query('SELECT * FROM posts WHERE id = $1', [id])
  if (result.rows.length === 0) return null
  return rowToPost(result.rows[0])
}

export async function getPostsByCreator(creatorId: string, status?: PostStatus): Promise<Post[]> {
  const values: unknown[] = [creatorId]
  let statusFilter = ''
  if (status) {
    values.push(status)
    statusFilter = ` AND p.status = $${values.length}`
  }

  const result = await pool.query(
    `SELECT p.*, row_to_json(c) AS channel, ct.text AS caption
     FROM posts p
     LEFT JOIN channels c ON c.id = p.channel_id
     LEFT JOIN captions ct ON ct.id = p.caption_id
     WHERE p.creator_id = $1${statusFilter}
     ORDER BY p.scheduled_at DESC`,
    values,
  )

  return result.rows.map((row) => ({
    ...rowToPost(row),
    channel: row.channel ? rowToChannel(row.channel as Record<string, unknown>) : undefined,
    caption: (row.caption as string | null) ?? undefined,
  }))
}

export async function updatePostStatus(
  id: string,
  status: PostStatus,
  extra?: Partial<Post>,
): Promise<void> {
  const fields: string[] = ['status = $1', 'updated_at = NOW()']
  const values: unknown[] = [status]
  let idx = 2

  if (extra?.published_at !== undefined) {
    fields.push(`published_at = $${idx++}`)
    values.push(extra.published_at)
  }
  if (extra?.platform_post_id !== undefined) {
    fields.push(`platform_post_id = $${idx++}`)
    values.push(extra.platform_post_id)
  }
  if (extra?.retry_count !== undefined) {
    fields.push(`retry_count = $${idx++}`)
    values.push(extra.retry_count)
  }
  if (extra?.last_error !== undefined) {
    fields.push(`last_error = $${idx++}`)
    values.push(extra.last_error)
  }
  if (extra?.scheduled_at !== undefined) {
    fields.push(`scheduled_at = $${idx++}`)
    values.push(extra.scheduled_at)
  }
  if (extra && 'next_retry_at' in extra) {
    fields.push(`next_retry_at = $${idx++}`)
    values.push(extra.next_retry_at ?? null)
  } else if (status === 'published' || status === 'failed' || status === 'cancelled') {
    // Terminal states never retry again.
    fields.push('next_retry_at = NULL')
  }

  values.push(id)
  await pool.query(`UPDATE posts SET ${fields.join(', ')} WHERE id = $${idx}`, values)
}

/** Move a post to a new time without changing its status. */
export async function updatePostScheduledAt(id: string, scheduledAt: Date): Promise<void> {
  await pool.query('UPDATE posts SET scheduled_at = $1, updated_at = NOW() WHERE id = $2', [
    scheduledAt,
    id,
  ])
}

/**
 * Reset a failed post so the scheduler retries it immediately.
 * Only acts on failed posts (returns null otherwise).
 */
export async function retryPost(id: string): Promise<Post | null> {
  const result = await pool.query(
    `UPDATE posts
     SET status = 'scheduled', retry_count = 0, next_retry_at = NULL,
         last_error = NULL, scheduled_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND status = 'failed'
     RETURNING *`,
    [id],
  )
  if (result.rows.length === 0) return null
  return rowToPost(result.rows[0])
}

/**
 * Atomically claim due posts for dispatch.
 *
 * `FOR UPDATE SKIP LOCKED` + the status guard mean concurrent scheduler
 * replicas can never claim the same post, so a post is published once.
 * next_retry_at gates retryable failures (durable across restarts).
 */
export async function claimScheduledPostsDue(cutoff: Date, limit = 25): Promise<Post[]> {
  const result = await pool.query(
    `UPDATE posts
     SET status = 'publishing', next_retry_at = NULL, updated_at = NOW()
     WHERE id IN (
       SELECT id FROM posts
       WHERE status = 'scheduled'
         AND scheduled_at <= $1
         AND (next_retry_at IS NULL OR next_retry_at <= NOW())
         AND COALESCE((
           SELECT ar.status
           FROM approval_requests ar
           WHERE ar.resource_type = 'post' AND ar.resource_id = posts.id
           ORDER BY ar.created_at DESC, ar.id DESC
           LIMIT 1
         ), 'none') NOT IN ('pending', 'changes_requested')
       ORDER BY scheduled_at ASC
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     RETURNING *`,
    [cutoff, limit],
  )
  return result.rows.map(rowToPost)
}

/**
 * Requeue posts left in 'publishing' by a crashed replica. Called once at
 * startup; the age threshold avoids touching in-flight dispatches.
 */
export async function requeueStalePublishing(olderThanMinutes = 15): Promise<number> {
  const result = await pool.query(
    `UPDATE posts
     SET status = 'scheduled', updated_at = NOW()
     WHERE status = 'publishing'
       AND updated_at < NOW() - INTERVAL '1 minute' * $1`,
    [olderThanMinutes],
  )
  return result.rowCount ?? 0
}

// ─── Batch functions ───────────────────────────────────────────────────────

export async function insertBatch(batch: Batch): Promise<Batch> {
  const result = await pool.query(
    `INSERT INTO batches
      (id, creator_id, name, post_ids, status, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [
      batch.id,
      batch.creator_id,
      batch.name,
      batch.post_ids,
      batch.status,
      batch.created_at,
      batch.updated_at,
    ],
  )
  return rowToBatch(result.rows[0])
}

export async function getBatchById(id: string): Promise<Batch | null> {
  const result = await pool.query('SELECT * FROM batches WHERE id = $1', [id])
  if (result.rows.length === 0) return null
  return rowToBatch(result.rows[0])
}

export async function updateBatchStatus(id: string, status: Batch['status']): Promise<void> {
  await pool.query('UPDATE batches SET status = $1, updated_at = NOW() WHERE id = $2', [status, id])
}

// ─── Caption functions ─────────────────────────────────────────────────────

export async function insertCaption(caption: Caption): Promise<Caption> {
  const result = await pool.query(
    `INSERT INTO captions
      (id, clip_id, asset_id, platform, text, character_count, hashtags, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      caption.id,
      caption.clip_id ?? null,
      caption.asset_id,
      caption.platform,
      caption.text,
      caption.character_count,
      caption.hashtags,
      caption.created_at,
    ],
  )
  return result.rows[0] as Caption
}

// ─── Channel functions ─────────────────────────────────────────────────────
export async function getChannelById(id: string): Promise<Channel | null> {
  const result = await pool.query('SELECT * FROM channels WHERE id = $1', [id])
  if (result.rows.length === 0) return null
  return rowToChannel(result.rows[0])
}

export async function updateChannelStatus(id: string, status: Channel['status']): Promise<void> {
  await pool.query('UPDATE channels SET status = $1, updated_at = NOW() WHERE id = $2', [
    status,
    id,
  ])
}

export async function cancelPostsByChannel(channelId: string): Promise<void> {
  await pool.query(
    "UPDATE posts SET status = 'cancelled', updated_at = NOW() WHERE channel_id = $1 AND status IN ('draft', 'scheduled')",
    [channelId],
  )
}

export async function incrementChannelPostCount(channelId: string): Promise<void> {
  await pool.query(
    'UPDATE channels SET post_count = post_count + 1, updated_at = NOW() WHERE id = $1',
    [channelId],
  )
}

// ─── A/B tests ──────────────────────────────────────────────────────────────

export interface AbTest {
  id: string
  creator_id: string
  name: string
  status: string
  winner_variant?: string
  created_at: Date
  updated_at: Date
}

function rowToAbTest(row: Record<string, unknown>): AbTest {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    name: row.name as string,
    status: row.status as string,
    winner_variant: (row.winner_variant as string | undefined) ?? undefined,
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

export async function insertAbTest(input: {
  creatorId: string
  name: string
}): Promise<AbTest> {
  const result = await pool.query(
    'INSERT INTO ab_tests (creator_id, name) VALUES ($1,$2) RETURNING *',
    [input.creatorId, input.name],
  )
  return rowToAbTest(result.rows[0])
}

export async function getAbTestById(id: string): Promise<AbTest | null> {
  const result = await pool.query('SELECT * FROM ab_tests WHERE id = $1', [id])
  return result.rows[0] ? rowToAbTest(result.rows[0]) : null
}

export async function getAbTestsByCreator(creatorId: string): Promise<AbTest[]> {
  const result = await pool.query(
    'SELECT * FROM ab_tests WHERE creator_id = $1 ORDER BY created_at DESC',
    [creatorId],
  )
  return result.rows.map(rowToAbTest)
}

export async function setAbTestWinner(id: string, winner: string): Promise<void> {
  await pool.query(
    "UPDATE ab_tests SET winner_variant = $2, status = 'completed', updated_at = now() WHERE id = $1",
    [id, winner],
  )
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

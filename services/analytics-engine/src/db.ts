// PostgreSQL client and data access functions for analytics-engine

import { createPgPool } from '@postpilot/db'
import type { PostMetrics, Insight, InsightFactor, Post, Channel, Platform } from '@postpilot/types'

const pool = createPgPool()

// ─── Row mappers ──────────────────────────────────────────────────────────────

function rowToPost(row: Record<string, unknown>): Post {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    channel_id: row.channel_id as string,
    asset_id: row.asset_id as string | undefined,
    clip_id: row.clip_id as string | undefined,
    caption_id: row.caption_id as string | undefined,
    batch_id: row.batch_id as string | undefined,
    scheduled_at: row.scheduled_at as Date,
    published_at: row.published_at as Date | undefined,
    platform_post_id: row.platform_post_id as string | undefined,
    status: row.status as Post['status'],
    retry_count: Number(row.retry_count),
    last_error: row.last_error as string | undefined,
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

function rowToPostMetrics(row: Record<string, unknown>): PostMetrics {
  return {
    id: row.id as string,
    post_id: row.post_id as string,
    platform: row.platform as Platform,
    ingested_at: row.ingested_at as Date,
    views: row.views != null ? Number(row.views) : undefined,
    likes: row.likes != null ? Number(row.likes) : undefined,
    comments: row.comments != null ? Number(row.comments) : undefined,
    shares: row.shares != null ? Number(row.shares) : undefined,
    watch_time_seconds: row.watch_time_seconds != null ? Number(row.watch_time_seconds) : undefined,
    engagement_rate: row.engagement_rate != null ? Number(row.engagement_rate) : undefined,
  }
}

// ─── Post queries ─────────────────────────────────────────────────────────────

export async function getPostById(id: string): Promise<Post | null> {
  const result = await pool.query('SELECT * FROM posts WHERE id = $1', [id])
  if (result.rows.length === 0) return null
  return rowToPost(result.rows[0])
}

export async function getPublishedPostsByChannel(channelId: string, since?: Date): Promise<Post[]> {
  if (since) {
    const result = await pool.query(
      "SELECT * FROM posts WHERE channel_id = $1 AND status = 'published' AND published_at >= $2 ORDER BY published_at DESC",
      [channelId, since],
    )
    return result.rows.map(rowToPost)
  }
  const result = await pool.query(
    "SELECT * FROM posts WHERE channel_id = $1 AND status = 'published' ORDER BY published_at DESC",
    [channelId],
  )
  return result.rows.map(rowToPost)
}

export async function getPublishedPostsByCreator(creatorId: string, since: Date): Promise<Post[]> {
  const result = await pool.query(
    "SELECT * FROM posts WHERE creator_id = $1 AND status = 'published' AND published_at >= $2 ORDER BY published_at DESC",
    [creatorId, since],
  )
  return result.rows.map(rowToPost)
}

// ─── Channel queries ──────────────────────────────────────────────────────────

export async function getChannelById(id: string): Promise<Channel | null> {
  const result = await pool.query('SELECT * FROM channels WHERE id = $1', [id])
  if (result.rows.length === 0) return null
  return rowToChannel(result.rows[0])
}

export async function getChannelsByCreator(creatorId: string): Promise<Channel[]> {
  const result = await pool.query(
    'SELECT * FROM channels WHERE creator_id = $1 ORDER BY created_at DESC',
    [creatorId],
  )
  return result.rows.map(rowToChannel)
}

// ─── Copilot audit log ───────────────────────────────────────────────────────

export interface CopilotActionInput {
  threadId: string
  creatorId: string
  toolName: string
  toolArguments: Record<string, unknown>
  approved: boolean
  result?: unknown
}

export async function insertCopilotAction(action: CopilotActionInput): Promise<void> {
  await pool.query(
    `INSERT INTO copilot_actions
       (thread_id, creator_id, tool_name, tool_arguments, approved, result)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      action.threadId,
      action.creatorId,
      action.toolName,
      JSON.stringify(action.toolArguments),
      action.approved,
      action.result === undefined ? null : JSON.stringify(action.result),
    ],
  )
}

// ─── PostMetrics queries ──────────────────────────────────────────────────────

export async function insertPostMetrics(metrics: PostMetrics): Promise<PostMetrics> {
  const result = await pool.query(
    `INSERT INTO post_metrics
      (id, post_id, platform, ingested_at, views, likes, comments, shares, watch_time_seconds, engagement_rate)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      metrics.id,
      metrics.post_id,
      metrics.platform,
      metrics.ingested_at,
      metrics.views ?? null,
      metrics.likes ?? null,
      metrics.comments ?? null,
      metrics.shares ?? null,
      metrics.watch_time_seconds ?? null,
      metrics.engagement_rate ?? null,
    ],
  )
  return rowToPostMetrics(result.rows[0])
}

export async function getMetricsByPostId(postId: string): Promise<PostMetrics | null> {
  const result = await pool.query('SELECT * FROM post_metrics WHERE post_id = $1', [postId])
  if (result.rows.length === 0) return null
  return rowToPostMetrics(result.rows[0])
}

/** Batch variant used by recommendation generation to avoid N+1 queries. */
export async function getMetricsByPostIds(postIds: string[]): Promise<PostMetrics[]> {
  if (postIds.length === 0) return []
  const result = await pool.query('SELECT * FROM post_metrics WHERE post_id = ANY($1)', [postIds])
  return result.rows.map(rowToPostMetrics)
}

export async function getMetricsByCreatorAndRange(
  creatorId: string,
  since: Date,
): Promise<PostMetrics[]> {
  const result = await pool.query(
    `SELECT pm.* FROM post_metrics pm
     JOIN posts p ON p.id = pm.post_id
     WHERE p.creator_id = $1 AND pm.ingested_at >= $2`,
    [creatorId, since],
  )
  return result.rows.map(rowToPostMetrics)
}

// ─── Insight queries ──────────────────────────────────────────────────────────

export async function insertInsight(
  insight: Omit<Insight, 'factors'> & { factors: InsightFactor[] },
): Promise<Insight> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const insightResult = await client.query(
      `INSERT INTO insights (id, post_id, creator_id, channel_id, recommendation, generated_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING *`,
      [
        insight.id,
        insight.post_id,
        insight.creator_id,
        insight.channel_id,
        insight.recommendation ?? null,
        insight.generated_at,
      ],
    )

    for (const factor of insight.factors) {
      await client.query(
        `INSERT INTO insight_factors (id, insight_id, label, description, impact, magnitude)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          crypto.randomUUID(),
          insightResult.rows[0].id,
          factor.label,
          factor.description,
          factor.impact,
          factor.magnitude,
        ],
      )
    }

    await client.query('COMMIT')

    return {
      id: insightResult.rows[0].id as string,
      post_id: insightResult.rows[0].post_id as string,
      creator_id: insightResult.rows[0].creator_id as string,
      channel_id: insightResult.rows[0].channel_id as string,
      factors: insight.factors,
      recommendation: insightResult.rows[0].recommendation as string | undefined,
      generated_at: insightResult.rows[0].generated_at as Date,
    }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function getInsightByPostId(postId: string): Promise<Insight | null> {
  const insightResult = await pool.query('SELECT * FROM insights WHERE post_id = $1', [postId])
  if (insightResult.rows.length === 0) return null

  const row = insightResult.rows[0]
  const factorsResult = await pool.query('SELECT * FROM insight_factors WHERE insight_id = $1', [
    row.id,
  ])

  return {
    id: row.id as string,
    post_id: row.post_id as string,
    creator_id: row.creator_id as string,
    channel_id: row.channel_id as string,
    factors: factorsResult.rows.map((f) => ({
      label: f.label as string,
      description: f.description as string,
      impact: f.impact as InsightFactor['impact'],
      magnitude: f.magnitude as InsightFactor['magnitude'],
    })),
    recommendation: row.recommendation as string | undefined,
    generated_at: row.generated_at as Date,
  }
}

// ─── Performance memory ─────────────────────────────────────────────────────

export interface PerformanceRow {
  post_id: string
  occurred_at: Date | null
  platform: Platform | null
  views: number | null
  engagement_rate: number | null
  caption_text: string | null
  hashtags: string[] | null
}

export interface PerformanceProfile {
  creator_id: string
  total_posts: number
  avg_engagement_rate: number | null
  best_platform: string | null
  best_hour: number | null
  best_day: number | null
  top_hashtags: string[]
  top_captions: string[]
  updated_at?: Date
}

export async function getPerformanceRows(creatorId: string): Promise<PerformanceRow[]> {
  const result = await pool.query(
    `SELECT p.id AS post_id,
            COALESCE(p.published_at, p.scheduled_at) AS occurred_at,
            pm.platform,
            pm.views,
            pm.engagement_rate,
            c.text AS caption_text,
            c.hashtags
     FROM posts p
     LEFT JOIN post_metrics pm ON pm.post_id = p.id
     LEFT JOIN captions c ON c.id = p.caption_id
     WHERE p.creator_id = $1
     ORDER BY COALESCE(p.published_at, p.scheduled_at) DESC`,
    [creatorId],
  )

  return result.rows.map((row) => ({
    post_id: row.post_id as string,
    occurred_at: (row.occurred_at as Date | null) ?? null,
    platform: (row.platform as Platform | null) ?? null,
    views: row.views != null ? Number(row.views) : null,
    engagement_rate: row.engagement_rate != null ? Number(row.engagement_rate) : null,
    caption_text: (row.caption_text as string | null) ?? null,
    hashtags: (row.hashtags as string[] | null) ?? null,
  }))
}

export async function getPerformanceProfile(
  creatorId: string,
): Promise<PerformanceProfile | null> {
  const result = await pool.query(
    'SELECT * FROM creator_performance_profiles WHERE creator_id = $1',
    [creatorId],
  )
  const row = result.rows[0]
  if (!row) return null

  return {
    creator_id: row.creator_id as string,
    total_posts: Number(row.total_posts),
    avg_engagement_rate:
      row.avg_engagement_rate != null ? Number(row.avg_engagement_rate) : null,
    best_platform: (row.best_platform as string | null) ?? null,
    best_hour: row.best_hour != null ? Number(row.best_hour) : null,
    best_day: row.best_day != null ? Number(row.best_day) : null,
    top_hashtags: (row.top_hashtags as string[]) ?? [],
    top_captions: (row.top_captions as string[]) ?? [],
    updated_at: row.updated_at as Date,
  }
}

export async function upsertPerformanceProfile(profile: PerformanceProfile): Promise<void> {
  await pool.query(
    `INSERT INTO creator_performance_profiles
       (creator_id, total_posts, avg_engagement_rate, best_platform, best_hour, best_day, top_hashtags, top_captions, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())
     ON CONFLICT (creator_id) DO UPDATE SET
       total_posts = EXCLUDED.total_posts,
       avg_engagement_rate = EXCLUDED.avg_engagement_rate,
       best_platform = EXCLUDED.best_platform,
       best_hour = EXCLUDED.best_hour,
       best_day = EXCLUDED.best_day,
       top_hashtags = EXCLUDED.top_hashtags,
       top_captions = EXCLUDED.top_captions,
       updated_at = now()`,
    [
      profile.creator_id,
      profile.total_posts,
      profile.avg_engagement_rate,
      profile.best_platform,
      profile.best_hour,
      profile.best_day,
      profile.top_hashtags,
      profile.top_captions,
    ],
  )
}

// ─── Autopilot ──────────────────────────────────────────────────────────────

export interface ReadyAsset {
  id: string
  filename: string
  media_type: 'video' | 'image'
  created_at: Date
}

export interface BrandVoiceRow {
  tone: string
  description: string | null
  banned_words: string[]
  emoji_policy: string
  example_captions: string[]
}

export interface AutopilotPlan {
  id: string
  creator_id: string
  thread_id: string
  goal: string
  cadence_per_week: number
  start_date: string
  end_date: string
  status: string
  created_at: Date
}

export interface AutopilotItem {
  id: string
  plan_id: string
  scheduled_at: Date
  channel_id: string | null
  asset_id: string | null
  caption: string
  status: string
  post_id: string | null
}

export async function getReadyAssetsByCreator(creatorId: string): Promise<ReadyAsset[]> {
  const result = await pool.query(
    `SELECT id, filename, media_type, created_at
     FROM assets
     WHERE creator_id = $1 AND status = 'ready' AND deleted_at IS NULL
     ORDER BY created_at DESC
     LIMIT 50`,
    [creatorId],
  )
  return result.rows.map((row) => ({
    id: row.id as string,
    filename: row.filename as string,
    media_type: row.media_type as 'video' | 'image',
    created_at: row.created_at as Date,
  }))
}

export async function getBrandVoiceForCreator(creatorId: string): Promise<BrandVoiceRow | null> {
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

export async function insertAutopilotPlan(input: {
  creatorId: string
  threadId: string
  goal: string
  cadencePerWeek: number
  startDate: string
  endDate: string
}): Promise<string> {
  const result = await pool.query(
    `INSERT INTO autopilot_plans
       (creator_id, thread_id, goal, cadence_per_week, start_date, end_date, status)
     VALUES ($1,$2,$3,$4,$5,$6,'awaiting_approval')
     RETURNING id`,
    [
      input.creatorId,
      input.threadId,
      input.goal,
      input.cadencePerWeek,
      input.startDate,
      input.endDate,
    ],
  )
  return result.rows[0].id as string
}

export async function updateAutopilotPlanStatus(planId: string, status: string): Promise<void> {
  await pool.query(
    'UPDATE autopilot_plans SET status = $2, updated_at = now() WHERE id = $1',
    [planId, status],
  )
}

export async function insertAutopilotItems(
  planId: string,
  items: Array<{
    scheduled_at: Date
    channel_id: string | null
    asset_id: string | null
    caption: string
  }>,
): Promise<AutopilotItem[]> {
  const inserted: AutopilotItem[] = []
  for (const item of items) {
    const result = await pool.query(
      `INSERT INTO autopilot_items
         (plan_id, scheduled_at, channel_id, asset_id, caption, status)
       VALUES ($1,$2,$3,$4,$5,'proposed')
       RETURNING *`,
      [planId, item.scheduled_at, item.channel_id, item.asset_id, item.caption],
    )
    inserted.push(rowToAutopilotItem(result.rows[0]))
  }
  return inserted
}

export async function updateAutopilotItem(
  itemId: string,
  input: { status: string; postId?: string | null },
): Promise<void> {
  await pool.query(
    'UPDATE autopilot_items SET status = $2, post_id = COALESCE($3, post_id) WHERE id = $1',
    [itemId, input.status, input.postId ?? null],
  )
}

export async function getAutopilotPlan(
  planId: string,
  creatorId: string,
): Promise<AutopilotPlan | null> {
  const result = await pool.query(
    'SELECT * FROM autopilot_plans WHERE id = $1 AND creator_id = $2',
    [planId, creatorId],
  )
  if (result.rows.length === 0) return null
  const row = result.rows[0]
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    thread_id: row.thread_id as string,
    goal: row.goal as string,
    cadence_per_week: Number(row.cadence_per_week),
    start_date: String(row.start_date),
    end_date: String(row.end_date),
    status: row.status as string,
    created_at: row.created_at as Date,
  }
}

export async function getAutopilotItems(planId: string): Promise<AutopilotItem[]> {
  const result = await pool.query(
    'SELECT * FROM autopilot_items WHERE plan_id = $1 ORDER BY scheduled_at ASC',
    [planId],
  )
  return result.rows.map(rowToAutopilotItem)
}

function rowToAutopilotItem(row: Record<string, unknown>): AutopilotItem {
  return {
    id: row.id as string,
    plan_id: row.plan_id as string,
    scheduled_at: row.scheduled_at as Date,
    channel_id: (row.channel_id as string | null) ?? null,
    asset_id: (row.asset_id as string | null) ?? null,
    caption: row.caption as string,
    status: row.status as string,
    post_id: (row.post_id as string | null) ?? null,
  }
}

// ─── A/B test metrics ───────────────────────────────────────────────────────

export interface AbVariantMetrics {
  variant_label: string | null
  post_count: number
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  engagement_rate: number | null
}

export async function getAbTestVariantMetrics(
  creatorId: string,
  abTestId: string,
): Promise<AbVariantMetrics[]> {
  const result = await pool.query(
    `SELECT p.variant_label,
            count(DISTINCT p.id) AS post_count,
            sum(pm.views) AS views,
            sum(pm.likes) AS likes,
            sum(pm.comments) AS comments,
            sum(pm.shares) AS shares,
            avg(pm.engagement_rate) AS engagement_rate
     FROM posts p
     LEFT JOIN post_metrics pm ON pm.post_id = p.id
     WHERE p.ab_test_id = $1 AND p.creator_id = $2
     GROUP BY p.variant_label
     ORDER BY p.variant_label`,
    [abTestId, creatorId],
  )

  return result.rows.map((row) => ({
    variant_label: (row.variant_label as string | null) ?? null,
    post_count: Number(row.post_count),
    views: row.views != null ? Number(row.views) : null,
    likes: row.likes != null ? Number(row.likes) : null,
    comments: row.comments != null ? Number(row.comments) : null,
    shares: row.shares != null ? Number(row.shares) : null,
    engagement_rate: row.engagement_rate != null ? Number(row.engagement_rate) : null,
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

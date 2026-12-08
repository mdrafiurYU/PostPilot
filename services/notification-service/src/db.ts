// PostgreSQL client and data access for notification-service

import { Pool } from 'pg'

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

export type NotificationType =
  | 'asset_ready'
  | 'post_published'
  | 'post_failed'
  | 'quality_shortfall'
  | 'reauth_required'
export type NotificationChannel = 'in_app' | 'push' | 'email'

export interface NotificationPreferences {
  creator_id: string
  in_app: boolean
  push: boolean
  email: boolean
  muted_types: NotificationType[]
}

export async function getNotificationPreferences(
  creatorId: string,
): Promise<NotificationPreferences> {
  const result = await pool.query('SELECT * FROM notification_preferences WHERE creator_id = $1', [
    creatorId,
  ])
  const row = result.rows[0]
  if (!row) {
    return { creator_id: creatorId, in_app: true, push: true, email: true, muted_types: [] }
  }
  return {
    creator_id: row.creator_id as string,
    in_app: row.in_app as boolean,
    push: row.push as boolean,
    email: row.email as boolean,
    muted_types: (row.muted_types as NotificationType[]) ?? [],
  }
}

export async function upsertNotificationPreferences(
  prefs: NotificationPreferences,
): Promise<NotificationPreferences> {
  const result = await pool.query(
    `INSERT INTO notification_preferences (creator_id, in_app, push, email, muted_types, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (creator_id) DO UPDATE SET
       in_app = EXCLUDED.in_app,
       push = EXCLUDED.push,
       email = EXCLUDED.email,
       muted_types = EXCLUDED.muted_types,
       updated_at = NOW()
     RETURNING *`,
    [prefs.creator_id, prefs.in_app, prefs.push, prefs.email, prefs.muted_types],
  )
  const row = result.rows[0]
  return {
    creator_id: row.creator_id as string,
    in_app: row.in_app as boolean,
    push: row.push as boolean,
    email: row.email as boolean,
    muted_types: (row.muted_types as NotificationType[]) ?? [],
  }
}

export interface Notification {
  id: string
  creator_id: string
  type: NotificationType
  channel: NotificationChannel
  title: string
  body: string
  metadata: Record<string, unknown>
  read: boolean
  created_at: Date
}

function rowToNotification(row: Record<string, unknown>): Notification {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    type: row.type as NotificationType,
    channel: row.channel as NotificationChannel,
    title: row.title as string,
    body: row.body as string,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    read: row.read as boolean,
    created_at: row.created_at as Date,
  }
}

export async function insertNotification(
  notification: Omit<Notification, 'read' | 'created_at'>,
): Promise<Notification> {
  const result = await pool.query(
    `INSERT INTO notifications (id, creator_id, type, channel, title, body, metadata, read, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, false, NOW())
     RETURNING *`,
    [
      notification.id,
      notification.creator_id,
      notification.type,
      notification.channel,
      notification.title,
      notification.body,
      JSON.stringify(notification.metadata),
    ],
  )
  return rowToNotification(result.rows[0])
}

export async function getNotificationsByCreator(creatorId: string): Promise<Notification[]> {
  const result = await pool.query(
    'SELECT * FROM notifications WHERE creator_id = $1 ORDER BY created_at DESC',
    [creatorId],
  )
  return result.rows.map(rowToNotification)
}

export async function markNotificationRead(id: string): Promise<void> {
  await pool.query('UPDATE notifications SET read = true WHERE id = $1', [id])
}

/** Marks every unread notification for a creator as read. Returns the count. */
export async function markAllNotificationsRead(creatorId: string): Promise<number> {
  const result = await pool.query(
    'UPDATE notifications SET read = true WHERE creator_id = $1 AND read = false',
    [creatorId],
  )
  return result.rowCount ?? 0
}

// ─── Creator lookups ─────────────────────────────────────────────────────────
// Events don't always carry creatorId, so resolve it from the owning resource.

export async function getCreatorIdForPost(postId: string): Promise<string | null> {
  const result = await pool.query('SELECT creator_id FROM posts WHERE id = $1', [postId])
  return (result.rows[0]?.creator_id as string | undefined) ?? null
}

export async function getCreatorIdForAsset(assetId: string): Promise<string | null> {
  const result = await pool.query('SELECT creator_id FROM assets WHERE id = $1', [assetId])
  return (result.rows[0]?.creator_id as string | undefined) ?? null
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

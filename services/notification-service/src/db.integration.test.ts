// Real-dependency integration test for the notification data layer.
// Runs when DATABASE_URL is set (CI migrations job), skipped otherwise.

import { describe, it, expect, afterAll } from 'vitest'
import { Pool } from 'pg'

const hasDb = Boolean(process.env.DATABASE_URL)
const seedPool = new Pool({ connectionString: process.env.DATABASE_URL })

async function seedCreator(): Promise<string> {
  const id = crypto.randomUUID()
  await seedPool.query(`INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'x')`, [
    id,
    `it-${id}@example.com`,
  ])
  return id
}

function makeNotification(creatorId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: crypto.randomUUID(),
    creator_id: creatorId,
    type: 'post_published' as const,
    channel: 'in_app' as const,
    title: 'Post published',
    body: 'Your post is live',
    metadata: { postId: 'post-1' },
    ...overrides,
  }
}

describe.skipIf(!hasDb)('notification-service db (real Postgres)', () => {
  afterAll(async () => {
    const { closePool } = await import('./db.js')
    await closePool()
    await seedPool.end()
  })

  it('inserts, lists and marks notifications read', async () => {
    const { insertNotification, getNotificationsByCreator, markNotificationRead } = await import(
      './db.js'
    )
    const creator = await seedCreator()

    const first = await insertNotification(makeNotification(creator))
    await insertNotification(makeNotification(creator, { title: 'Second' }))

    expect(first.read).toBe(false)
    expect(first.created_at).toBeTruthy()

    await markNotificationRead(first.id)
    const list = await getNotificationsByCreator(creator)
    expect(list).toHaveLength(2)
    expect(list.find((n) => n.id === first.id)?.read).toBe(true)

    await seedPool.query('DELETE FROM users WHERE id = $1', [creator])
  })

  it('marks every unread notification as read for one creator only', async () => {
    const { insertNotification, markAllNotificationsRead, getNotificationsByCreator } =
      await import('./db.js')
    const creatorA = await seedCreator()
    const creatorB = await seedCreator()

    await insertNotification(makeNotification(creatorA))
    await insertNotification(makeNotification(creatorA))
    await insertNotification(makeNotification(creatorB))

    expect(await markAllNotificationsRead(creatorA)).toBe(2)
    expect((await getNotificationsByCreator(creatorA)).every((n) => n.read)).toBe(true)
    expect((await getNotificationsByCreator(creatorB)).some((n) => !n.read)).toBe(true)

    await seedPool.query('DELETE FROM users WHERE id = ANY($1)', [[creatorA, creatorB]])
  })

  it('returns defaults and persists notification preferences', async () => {
    const { getNotificationPreferences, upsertNotificationPreferences } = await import('./db.js')
    const creator = await seedCreator()

    const defaults = await getNotificationPreferences(creator)
    expect(defaults).toMatchObject({ in_app: true, push: true, email: true, muted_types: [] })

    await upsertNotificationPreferences({
      creator_id: creator,
      in_app: true,
      push: false,
      email: false,
      muted_types: ['post_published'],
    })

    const saved = await getNotificationPreferences(creator)
    expect(saved.push).toBe(false)
    expect(saved.email).toBe(false)
    expect(saved.muted_types).toEqual(['post_published'])

    await seedPool.query('DELETE FROM users WHERE id = $1', [creator])
  })
})

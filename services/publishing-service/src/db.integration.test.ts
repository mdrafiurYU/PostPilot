// Real-dependency integration test for the publishing data layer.
// Runs when DATABASE_URL is set (CI migrations job), skipped otherwise.

import { describe, it, expect, afterAll } from 'vitest'
import { Pool } from 'pg'

const hasDb = Boolean(process.env.DATABASE_URL)
const seedPool = new Pool({ connectionString: process.env.DATABASE_URL })

async function seedCreatorAndChannel(): Promise<{ creator: string; channel: string }> {
  const creator = crypto.randomUUID()
  const channel = crypto.randomUUID()
  await seedPool.query(`INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'x')`, [
    creator,
    `it-${creator}@example.com`,
  ])
  await seedPool.query(
    `INSERT INTO channels
       (id, creator_id, platform, platform_user_id, platform_username,
        token_vault_key, token_expires_at, status, post_count)
     VALUES ($1, $2, 'tiktok', $3, 'creator', 'key', NOW() + interval '1 hour', 'active', 0)`,
    [channel, creator, `pu-${channel}`],
  )
  return { creator, channel }
}

function makePost(creator: string, channel: string, overrides: Record<string, unknown> = {}) {
  const now = new Date()
  return {
    id: crypto.randomUUID(),
    creator_id: creator,
    channel_id: channel,
    scheduled_at: new Date(Date.now() - 1000), // due
    status: 'scheduled' as const,
    retry_count: 0,
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

async function cleanup(creator: string): Promise<void> {
  await seedPool.query('DELETE FROM posts WHERE creator_id = $1', [creator])
  await seedPool.query('DELETE FROM channels WHERE creator_id = $1', [creator])
  await seedPool.query('DELETE FROM users WHERE id = $1', [creator])
}

describe.skipIf(!hasDb)('publishing-service db (real Postgres)', () => {
  afterAll(async () => {
    const { closePool } = await import('./db.js')
    await closePool()
    await seedPool.end()
  })

  it('inserts a post and lists it with its channel', async () => {
    const { insertPost, getPostsByCreator } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()

    const post = await insertPost(makePost(creator, channel))
    const posts = await getPostsByCreator(creator)

    expect(posts).toHaveLength(1)
    expect(posts[0].id).toBe(post.id)
    expect(posts[0].channel?.id).toBe(channel)

    await cleanup(creator)
  })

  it('claims a due post exactly once (atomic, SKIP LOCKED)', async () => {
    const { insertPost, claimScheduledPostsDue } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()
    await insertPost(makePost(creator, channel))

    const cutoff = new Date(Date.now() + 60_000)
    const first = await claimScheduledPostsDue(cutoff)
    const second = await claimScheduledPostsDue(cutoff)

    expect(first).toHaveLength(1)
    expect(first[0].status).toBe('publishing')
    expect(second).toHaveLength(0)

    await cleanup(creator)
  })

  it('holds posts with a pending approval and releases them once approved', async () => {
    const { insertPost, claimScheduledPostsDue } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()
    const post = await insertPost(makePost(creator, channel))

    const approvalId = crypto.randomUUID()
    await seedPool.query(
      `INSERT INTO approval_requests
         (id, creator_id, resource_type, resource_id, title, status, token)
       VALUES ($1, $2, 'post', $3, 'Post approval', 'pending', $4)`,
      [approvalId, creator, post.id, crypto.randomUUID()],
    )

    const cutoff = new Date(Date.now() + 60_000)
    expect(await claimScheduledPostsDue(cutoff)).toHaveLength(0)

    await seedPool.query(`UPDATE approval_requests SET status = 'approved' WHERE id = $1`, [
      approvalId,
    ])
    const claimed = await claimScheduledPostsDue(cutoff)
    expect(claimed).toHaveLength(1)
    expect(claimed[0].id).toBe(post.id)

    await cleanup(creator)
  })

  it('holds posts when changes are requested and allows them again after withdrawal', async () => {
    const { insertPost, claimScheduledPostsDue } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()
    const post = await insertPost(makePost(creator, channel))

    await seedPool.query(
      `INSERT INTO approval_requests
         (creator_id, resource_type, resource_id, title, status, token)
       VALUES ($1, 'post', $2, 'Post approval', 'approved', $3)`,
      [creator, post.id, crypto.randomUUID()],
    )
    const latest = crypto.randomUUID()
    await seedPool.query(
      `INSERT INTO approval_requests
         (id, creator_id, resource_type, resource_id, title, status, token, feedback)
       VALUES ($1, $2, 'post', $3, 'Post approval', 'changes_requested', $4, 'Tighten the hook')`,
      [latest, creator, post.id, crypto.randomUUID()],
    )

    const cutoff = new Date(Date.now() + 60_000)
    expect(await claimScheduledPostsDue(cutoff)).toHaveLength(0)

    await seedPool.query(`UPDATE approval_requests SET status = 'withdrawn' WHERE id = $1`, [latest])
    const claimed = await claimScheduledPostsDue(cutoff)
    expect(claimed).toHaveLength(1)

    await cleanup(creator)
  })

  it('does not claim posts whose retry time has not passed', async () => {
    const { insertPost, claimScheduledPostsDue } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()
    await insertPost(
      makePost(creator, channel, { next_retry_at: new Date(Date.now() + 60_000) }),
    )

    const claimed = await claimScheduledPostsDue(new Date(Date.now() + 60_000))
    expect(claimed).toHaveLength(0)

    await cleanup(creator)
  })

  it('retries only failed posts', async () => {
    const { insertPost, updatePostStatus, retryPost, getPostById } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()
    const post = await insertPost(makePost(creator, channel))

    expect(await retryPost(post.id)).toBeNull() // still scheduled

    await updatePostStatus(post.id, 'failed', { retry_count: 3, last_error: 'boom' })
    const retried = await retryPost(post.id)

    expect(retried?.status).toBe('scheduled')
    expect(retried?.retry_count).toBe(0)
    expect((await getPostById(post.id))?.last_error).toBeNull()

    await cleanup(creator)
  })

  it('persists a caption and links it to a post', async () => {
    const { insertPost, insertCaption } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()

    const assetId = crypto.randomUUID()
    await seedPool.query(
      `INSERT INTO assets
         (id, creator_id, filename, media_type, format, file_size_bytes, s3_key, status)
       VALUES ($1, $2, 'a.mp4', 'video', 'mp4', 1, 'k/a.mp4', 'ready')`,
      [assetId, creator],
    )

    const caption = await insertCaption({
      id: crypto.randomUUID(),
      asset_id: assetId,
      platform: 'tiktok',
      text: 'Hello #world',
      character_count: 12,
      hashtags: ['world'],
      created_at: new Date(),
    })
    expect(caption.hashtags).toEqual(['world'])

    const post = await insertPost(makePost(creator, channel, { caption_id: caption.id }))
    expect(post.caption_id).toBe(caption.id)

    await seedPool.query('DELETE FROM captions WHERE id = $1', [caption.id])
    await cleanup(creator)
  })
})

// Real-dependency integration test for the asset data layer.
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

function makeAsset(creatorId: string, overrides: Record<string, unknown> = {}) {
  const now = new Date()
  return {
    id: crypto.randomUUID(),
    creator_id: creatorId,
    filename: 'clip.mp4',
    media_type: 'video' as const,
    format: 'mp4' as const,
    file_size_bytes: 100,
    s3_key: `assets/${crypto.randomUUID()}/original/clip.mp4`,
    status: 'ready' as const,
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

describe.skipIf(!hasDb)('asset-service db (real Postgres)', () => {
  afterAll(async () => {
    const { closePool } = await import('./db.js')
    await closePool()
    await seedPool.end()
  })

  it('inserts, lists, paginates and soft-deletes assets', async () => {
    const { insertAsset, getAssetById, getAssetsByCreator, countAssetsByCreator, softDeleteAsset } =
      await import('./db.js')

    const creator = await seedCreator()
    for (let i = 0; i < 3; i++) {
      await insertAsset(makeAsset(creator, { filename: `f${i}.mp4` }))
    }

    expect(await countAssetsByCreator(creator)).toBe(3)
    const firstPage = await getAssetsByCreator(creator, 2, 0)
    expect(firstPage).toHaveLength(2)
    expect(await getAssetsByCreator(creator, 2, 2)).toHaveLength(1)

    await softDeleteAsset(firstPage[0].id)
    expect(await getAssetById(firstPage[0].id)).toBeNull()
    expect(await countAssetsByCreator(creator)).toBe(2)

    await seedPool.query('DELETE FROM users WHERE id = $1', [creator])
  })

  it('resolves public approval media for a post clip and hides withdrawn approvals', async () => {
    const { insertAsset, getApprovalMediaByToken } = await import('./db.js')

    const creator = await seedCreator()
    const asset = await insertAsset(makeAsset(creator))
    const channel = crypto.randomUUID()
    await seedPool.query(
      `INSERT INTO channels
         (id, creator_id, platform, platform_user_id, platform_username,
          token_vault_key, token_expires_at, status, post_count)
       VALUES ($1, $2, 'tiktok', $3, 'creator', 'key', NOW() + interval '1 hour', 'active', 0)`,
      [channel, creator, `pu-${channel}`],
    )

    const clip = crypto.randomUUID()
    await seedPool.query(
      `INSERT INTO clips
         (id, asset_id, start_seconds, end_seconds, duration_seconds, engagement_score, s3_key)
       VALUES ($1, $2, 0, 15, 15, 0.9, $3)`,
      [clip, asset.id, 'clips/asset-1/clip-1.mp4'],
    )
    const post = crypto.randomUUID()
    await seedPool.query(
      `INSERT INTO posts (id, creator_id, channel_id, asset_id, clip_id, scheduled_at, status)
       VALUES ($1, $2, $3, $4, $5, NOW() + interval '1 hour', 'scheduled')`,
      [post, creator, channel, asset.id, clip],
    )
    const token = crypto.randomUUID()
    const approvalId = crypto.randomUUID()
    await seedPool.query(
      `INSERT INTO approval_requests
         (id, creator_id, resource_type, resource_id, title, status, token)
       VALUES ($1, $2, 'post', $3, 'Post approval', 'pending', $4)`,
      [approvalId, creator, post, token],
    )

    expect(await getApprovalMediaByToken(token)).toEqual({
      filename: 'clip.mp4',
      media_type: 'video',
      format: 'mp4',
      s3_key: 'clips/asset-1/clip-1.mp4',
      clip_id: clip,
    })

    await seedPool.query(`UPDATE approval_requests SET status = 'withdrawn' WHERE id = $1`, [
      approvalId,
    ])
    expect(await getApprovalMediaByToken(token)).toBeNull()

    await seedPool.query('DELETE FROM posts WHERE id = $1', [post])
    await seedPool.query('DELETE FROM channels WHERE id = $1', [channel])
    await seedPool.query('DELETE FROM users WHERE id = $1', [creator])
  })

  it('filters by status and filename', async () => {
    const { insertAsset, getAssetsByCreator, countAssetsByCreator } = await import('./db.js')

    const creator = await seedCreator()
    await insertAsset(makeAsset(creator, { filename: 'draft-video.mp4', status: 'uploaded' }))
    await insertAsset(makeAsset(creator, { filename: 'ready-video.mp4', status: 'ready' }))

    expect(await countAssetsByCreator(creator, { status: 'ready' })).toBe(1)
    expect(await getAssetsByCreator(creator, 10, 0, { q: 'draft' })).toHaveLength(1)
    expect(await getAssetsByCreator(creator, 10, 0, { mediaType: 'image' })).toHaveLength(0)

    await seedPool.query('DELETE FROM users WHERE id = $1', [creator])
  })
})

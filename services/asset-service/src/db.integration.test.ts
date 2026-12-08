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

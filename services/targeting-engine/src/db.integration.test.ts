// Real-dependency integration test for the targeting data layer.
// Runs when DATABASE_URL is set (CI migrations job), skipped otherwise.

import { describe, it, expect, afterAll } from 'vitest'
import { Pool } from 'pg'
import type { HashtagSuggestion } from '@postpilot/types'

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

function makeSuggestions(): HashtagSuggestion[] {
  return [
    { hashtag: 'viral', platform: 'tiktok', volume_tier: 'high', predicted_reach_score: 90, rank: 1 },
    { hashtag: 'creator', platform: 'tiktok', volume_tier: 'mid', predicted_reach_score: 70, rank: 2 },
    { hashtag: 'niche', platform: 'tiktok', volume_tier: 'niche', predicted_reach_score: 40, rank: 3 },
  ]
}

describe.skipIf(!hasDb)('targeting-engine db (real Postgres)', () => {
  afterAll(async () => {
    const { closePool } = await import('./db.js')
    await closePool()
    await seedPool.end()
  })

  it('batch-upserts hashtag suggestions and replaces previous ones', async () => {
    const { upsertHashtagSuggestions, getHashtagSuggestions } = await import('./db.js')
    const postId = crypto.randomUUID()

    await upsertHashtagSuggestions(postId, makeSuggestions())
    let stored = await getHashtagSuggestions(postId, 'tiktok')
    expect(stored).toHaveLength(3)
    // Sorted by predicted reach descending.
    expect(stored.map((s) => s.hashtag)).toEqual(['viral', 'creator', 'niche'])

    // A second upsert replaces, not duplicates.
    await upsertHashtagSuggestions(postId, [makeSuggestions()[0]])
    stored = await getHashtagSuggestions(postId, 'tiktok')
    expect(stored).toHaveLength(1)

    await seedPool.query('DELETE FROM hashtag_suggestions WHERE post_id = $1', [postId])
  })

  it('returns a channel by id', async () => {
    const { getChannel } = await import('./db.js')
    const { creator, channel } = await seedCreatorAndChannel()

    const found = await getChannel(channel)
    expect(found?.id).toBe(channel)
    expect(found?.creator_id).toBe(creator)
    expect(found?.platform).toBe('tiktok')
    expect(await getChannel(crypto.randomUUID())).toBeNull()

    await seedPool.query('DELETE FROM channels WHERE creator_id = $1', [creator])
    await seedPool.query('DELETE FROM users WHERE id = $1', [creator])
  })
})

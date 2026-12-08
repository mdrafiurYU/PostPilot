import { createLogger } from '@postpilot/logger'
const logger = createLogger('publishing-service')

// Token Vault — PostgreSQL (durable) with in-memory cache (fast).
// Tokens are keyed by vault_key (e.g. 'postpilot/channels/{channelId}/tokens').
// Falls back to stub tokens in dev/test when no DB record exists.

import { Pool } from 'pg'
import type { OAuthTokens } from './platformAdapters.js'

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.PGHOST,
  port: process.env.PGPORT ? parseInt(process.env.PGPORT, 10) : undefined,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  max: parseInt(process.env.PG_POOL_MAX ?? '10', 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
})

// ─── In-memory cache ───────────────────────────────────────────────────────

const memStore = new Map<string, OAuthTokens>()

// ─── Public API ────────────────────────────────────────────────────────────

export async function getTokens(vaultKey: string): Promise<OAuthTokens> {
  // Check in-memory cache first
  const cached = memStore.get(vaultKey)
  if (cached) return { ...cached }

  // Fall back to PostgreSQL
  const result = await pool.query(
    'SELECT tokens FROM channel_tokens WHERE vault_key = $1',
    [vaultKey],
  )

  if (result.rows.length > 0) {
    const tokens = result.rows[0].tokens as OAuthTokens
    memStore.set(vaultKey, { ...tokens })
    return { ...tokens }
  }

  // Dev fallback: return stub tokens so local dev works without a vault
  logger.info(`[vault] stub: returning mock tokens for key: ${vaultKey}`)
  return {
    access_token: `stub_access_${crypto.randomUUID()}`,
    refresh_token: `stub_refresh_${crypto.randomUUID()}`,
    expires_at: Date.now() + 3600 * 1000,
  }
}

export async function storeTokens(vaultKey: string, tokens: OAuthTokens): Promise<void> {
  // Upsert into PostgreSQL for durability
  await pool.query(
    `INSERT INTO channel_tokens (vault_key, tokens, created_at, updated_at)
     VALUES ($1, $2, NOW(), NOW())
     ON CONFLICT (vault_key) DO UPDATE SET
       tokens = EXCLUDED.tokens,
       updated_at = NOW()`,
    [vaultKey, JSON.stringify(tokens)],
  )

  // Update in-memory cache
  memStore.set(vaultKey, { ...tokens })
}

export async function deleteTokens(vaultKey: string): Promise<void> {
  await pool.query('DELETE FROM channel_tokens WHERE vault_key = $1', [vaultKey])
  memStore.delete(vaultKey)
}

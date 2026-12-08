// Token Vault — PostgreSQL-backed (shared channel_tokens table).
//
// auth-service writes OAuth tokens under `postpilot/channels/{channelId}/tokens`;
// analytics-engine reads them here to fetch platform metrics.

import { Pool } from 'pg'

export interface OAuthTokens {
  access_token: string
  refresh_token: string
  expires_at: number // unix timestamp ms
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
  connectionTimeoutMillis: 10_000,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
})

const memStore = new Map<string, OAuthTokens>()

export async function getTokens(vaultKey: string): Promise<OAuthTokens> {
  const cached = memStore.get(vaultKey)
  if (cached) return { ...cached }

  const result = await pool.query('SELECT tokens FROM channel_tokens WHERE vault_key = $1', [
    vaultKey,
  ])
  if (result.rows.length === 0) {
    throw new Error(`[vault] no tokens found for key: ${vaultKey}`)
  }

  const tokens = result.rows[0].tokens as OAuthTokens
  memStore.set(vaultKey, { ...tokens })
  return { ...tokens }
}

export async function storeTokens(vaultKey: string, tokens: OAuthTokens): Promise<void> {
  await pool.query(
    `INSERT INTO channel_tokens (vault_key, tokens, created_at, updated_at)
     VALUES ($1, $2, NOW(), NOW())
     ON CONFLICT (vault_key) DO UPDATE SET
       tokens = EXCLUDED.tokens,
       updated_at = NOW()`,
    [vaultKey, JSON.stringify(tokens)],
  )
  memStore.set(vaultKey, { ...tokens })
}

export async function deleteTokens(vaultKey: string): Promise<void> {
  await pool.query('DELETE FROM channel_tokens WHERE vault_key = $1', [vaultKey])
  memStore.delete(vaultKey)
}

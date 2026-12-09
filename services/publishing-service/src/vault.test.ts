import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockQuery = vi.fn()

vi.mock('@postpilot/db', () => ({
  createPgPool: vi.fn().mockImplementation(() => ({
    query: mockQuery,
  })),
}))

describe('publishing-service vault', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
  })

  it('stores tokens in DB and caches them in memory', async () => {
    const { storeTokens, getTokens } = await import('./vault.js')
    mockQuery.mockResolvedValueOnce({ rows: [] })

    const tokens = {
      access_token: 'acc-1',
      refresh_token: 'ref-1',
      expires_at: Date.now() + 3600_000,
    }

    await storeTokens('key-1', tokens)
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO channel_tokens'),
      ['key-1', JSON.stringify(tokens)],
    )

    // Subsequent getTokens hits in-memory cache (no additional DB query)
    const fetched = await getTokens('key-1')
    expect(fetched).toEqual(tokens)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('loads tokens from DB on cache miss', async () => {
    const { getTokens } = await import('./vault.js')
    const tokens = {
      access_token: 'acc-db',
      refresh_token: 'ref-db',
      expires_at: 999999,
    }
    mockQuery.mockResolvedValueOnce({ rows: [{ tokens }] })

    const fetched = await getTokens('key-db')
    expect(fetched).toEqual(tokens)
    expect(mockQuery).toHaveBeenCalledWith(
      'SELECT tokens FROM channel_tokens WHERE vault_key = $1',
      ['key-db'],
    )
  })

  it('falls back to stub tokens when key is not in DB', async () => {
    const { getTokens } = await import('./vault.js')
    mockQuery.mockResolvedValueOnce({ rows: [] })

    const fetched = await getTokens('missing-key')
    expect(fetched.access_token).toMatch(/^stub_access_/)
    expect(fetched.refresh_token).toMatch(/^stub_refresh_/)
  })

  it('deletes tokens from DB and evicts from memory cache', async () => {
    const { storeTokens, deleteTokens, getTokens } = await import('./vault.js')
    mockQuery.mockResolvedValue({ rows: [] })

    await storeTokens('key-del', {
      access_token: 'acc-del',
      refresh_token: 'ref-del',
      expires_at: 123,
    })

    await deleteTokens('key-del')
    expect(mockQuery).toHaveBeenCalledWith(
      'DELETE FROM channel_tokens WHERE vault_key = $1',
      ['key-del'],
    )

    const afterDelete = await getTokens('key-del')
    expect(afterDelete.access_token).toMatch(/^stub_access_/)
  })
})

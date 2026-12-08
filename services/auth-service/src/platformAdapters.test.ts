import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Platform } from '@postpilot/types'
import {
  getOAuthConfig,
  exchangeCodeForTokens,
  fetchPlatformUserProfile,
  revokeTokenOnPlatform,
  refreshOAuthToken,
} from './platformAdapters.js'

describe('auth-service platformAdapters', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.restoreAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('throws for unsupported platform', () => {
    expect(() => getOAuthConfig('invalid' as Platform)).toThrow('unsupported platform')
  })

  describe('stub mode', () => {
    it('returns stub tokens when exchanging code in test mode', async () => {
      const cfg = getOAuthConfig('youtube')
      const res = await exchangeCodeForTokens('youtube', cfg, 'code-1', 'http://localhost/cb')
      expect(res.access_token).toMatch(/^stub_access_/)
      expect(res.refresh_token).toMatch(/^stub_refresh_/)
      expect(res.platform_username).toBe('stub_username')
    })

    it('returns stub access token on refresh', async () => {
      const cfg = getOAuthConfig('tiktok')
      const res = await refreshOAuthToken('tiktok', cfg, 'ref-1')
      expect('access_token' in res && res.access_token).toMatch(/^stub_access_/)
    })
  })

  describe('production mode (real HTTP fetch)', () => {
    beforeEach(() => {
      process.env.STUB_OAUTH = 'false'
    })

    it('exchanges code and fetches YouTube channel profile', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      fetchMock
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ access_token: 'yt-acc', refresh_token: 'yt-ref', expires_in: 3600 }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ items: [{ id: 'UC123', snippet: { title: 'MyChannel' } }] }),
            { status: 200 },
          ),
        )

      const cfg = { ...getOAuthConfig('youtube'), clientId: 'cid', clientSecret: 'csec' }
      const res = await exchangeCodeForTokens('youtube', cfg, 'auth-code', 'http://localhost/cb')

      expect(res.access_token).toBe('yt-acc')
      expect(res.refresh_token).toBe('yt-ref')
      expect(res.platform_user_id).toBe('UC123')
      expect(res.platform_username).toBe('MyChannel')
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('exchanges code and fetches TikTok nested data format', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      fetchMock
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: { access_token: 'tt-acc', refresh_token: 'tt-ref', expires_in: 7200, open_id: 'open-1' },
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ data: { user: { open_id: 'open-1', display_name: 'TikTokStar' } } }),
            { status: 200 },
          ),
        )

      const cfg = { ...getOAuthConfig('tiktok'), clientId: 'tt-cid', clientSecret: 'tt-csec' }
      const res = await exchangeCodeForTokens('tiktok', cfg, 'tt-code', 'http://localhost/cb')

      expect(res.access_token).toBe('tt-acc')
      expect(res.platform_user_id).toBe('open-1')
      expect(res.platform_username).toBe('TikTokStar')
    })

    it('throws when token endpoint returns non-OK status', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response('invalid_grant', { status: 400 }),
      )

      const cfg = getOAuthConfig('linkedin')
      await expect(
        exchangeCodeForTokens('linkedin', cfg, 'bad-code', 'http://localhost/cb'),
      ).rejects.toThrow('OAuth token exchange failed for linkedin (400)')
    })

    it('refreshes OAuth token and handles 401/403 expiry', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const cfg = getOAuthConfig('instagram')

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'new-ig-acc', expires_in: 5184000 }), { status: 200 }),
      )
      const ok = await refreshOAuthToken('instagram', cfg, 'old-ref')
      expect(ok).toEqual({ access_token: 'new-ig-acc', refresh_token: undefined, expires_in: 5184000 })

      fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }))
      const expired = await refreshOAuthToken('instagram', cfg, 'revoked-ref')
      expect(expired).toEqual({ error: 401 })
    })

    it('revokes tokens on all platforms', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))
      const cfg = { ...getOAuthConfig('facebook'), clientId: 'cid', clientSecret: 'csec' }

      await revokeTokenOnPlatform('tiktok', 'tok', cfg)
      expect(fetchMock).toHaveBeenLastCalledWith('https://open-api.tiktok.com/oauth/revoke/', expect.anything())

      await revokeTokenOnPlatform('youtube', 'tok', cfg)
      expect(fetchMock).toHaveBeenLastCalledWith(
        'https://oauth2.googleapis.com/revoke?token=tok',
        expect.objectContaining({ method: 'POST' }),
      )

      await revokeTokenOnPlatform('facebook', 'tok', cfg)
      expect(fetchMock).toHaveBeenLastCalledWith(
        'https://graph.facebook.com/v18.0/me/permissions?access_token=tok',
        expect.objectContaining({ method: 'DELETE' }),
      )

      await revokeTokenOnPlatform('linkedin', 'tok', cfg)
      expect(fetchMock).toHaveBeenLastCalledWith('https://www.linkedin.com/oauth/v2/revoke', expect.anything())
    })

    it('fetchPlatformUserProfile handles Instagram, LinkedIn, and Facebook profiles', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'ig1', username: 'ig_creator' })))
      expect(await fetchPlatformUserProfile('instagram', 't')).toEqual({
        platform_user_id: 'ig1',
        platform_username: 'ig_creator',
      })

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'li1', localizedFirstName: 'Jane', localizedLastName: 'Doe' })),
      )
      expect(await fetchPlatformUserProfile('linkedin', 't')).toEqual({
        platform_user_id: 'li1',
        platform_username: 'Jane Doe',
      })

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'fb1', name: 'PageName' })))
      expect(await fetchPlatformUserProfile('facebook', 't')).toEqual({
        platform_user_id: 'fb1',
        platform_username: 'PageName',
      })
    })
  })
})

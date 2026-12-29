import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Platform } from '@postpilot/types'
import {
  buildAuthorizationUrl,
  getOAuthConfig,
  exchangeCodeForTokens,
  fetchPlatformUserProfile,
  revokeTokenOnPlatform,
  refreshOAuthToken,
  OAuthAdapterError,
} from './platformAdapters.js'

describe('auth-service platformAdapters', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.restoreAllMocks()
    process.env = { ...originalEnv }
    delete process.env.META_GRAPH_API_VERSION
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('throws for unsupported platform', () => {
    expect(() => getOAuthConfig('invalid' as Platform)).toThrow('unsupported platform')
  })

  describe('authorization URLs', () => {
    it.each<Platform>(['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook'])(
      'builds a valid %s authorization URL with the configured client id',
      (platform) => {
        const config = { ...getOAuthConfig(platform), clientId: 'client-123', clientSecret: 'sec' }
        const url = new URL(buildAuthorizationUrl(config, 'state-1', 'https://api.example/auth/cb'))

        expect(url.searchParams.get('response_type')).toBe('code')
        expect(url.searchParams.get('state')).toBe('state-1')
        expect(url.searchParams.get('redirect_uri')).toBe('https://api.example/auth/cb')
        if (platform === 'tiktok') {
          expect(url.searchParams.get('client_key')).toBe('client-123')
          expect(url.searchParams.get('client_id')).toBeNull()
          expect(url.searchParams.get('scope')).toContain(',')
        } else {
          expect(url.searchParams.get('client_id')).toBe('client-123')
        }
      },
    )

    it('requests TikTok scopes comma-separated from the v2 authorize endpoint', () => {
      const config = { ...getOAuthConfig('tiktok'), clientId: 'ck', clientSecret: 'cs' }
      const url = new URL(buildAuthorizationUrl(config, 'st', 'https://api.example/cb'))
      expect(url.origin + url.pathname).toBe('https://www.tiktok.com/v2/auth/authorize/')
      expect(url.searchParams.get('scope')).toBe('user.info.basic,video.list,video.upload')
    })

    it('requests offline access from Google so a refresh token is issued', () => {
      const config = { ...getOAuthConfig('youtube'), clientId: 'cid', clientSecret: 'cs' }
      const url = new URL(buildAuthorizationUrl(config, 'st', 'https://api.example/cb'))
      expect(url.searchParams.get('access_type')).toBe('offline')
      expect(url.searchParams.get('prompt')).toBe('consent')
    })

    it('uses LinkedIn OpenID Connect scopes for new apps', () => {
      const config = getOAuthConfig('linkedin')
      expect(config.scopes).toEqual(expect.arrayContaining(['openid', 'profile', 'w_member_social']))
      expect(config.scopes).not.toContain('r_liteprofile')
    })

    it('requests the permissions needed to list Pages for Facebook and Instagram', () => {
      expect(getOAuthConfig('facebook').scopes).toContain('pages_show_list')
      expect(getOAuthConfig('instagram').scopes).toContain('pages_show_list')
      expect(getOAuthConfig('instagram').scopes).toContain('instagram_content_publish')
      expect(getOAuthConfig('instagram').scopes).toContain('business_management')
    })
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

    it('exchanges code with TikTok v2 client_key params and reads the open_id profile', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      fetchMock
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              access_token: 'tt-acc',
              refresh_token: 'tt-ref',
              expires_in: 7200,
              open_id: 'open-1',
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

      const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]
      expect(tokenUrl).toBe('https://open.tiktokapis.com/v2/oauth/token/')
      const body = new URLSearchParams(String(tokenInit?.body))
      expect(body.get('client_key')).toBe('tt-cid')
      expect(body.get('client_id')).toBeNull()
      expect(fetchMock.mock.calls[1][0]).toBe(
        'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name',
      )
    })

    it('exchanges code for a Facebook Page token via the long-lived user token', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      fetchMock
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: 'short-user-token' }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ access_token: 'long-user-token', expires_in: 5184000 }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: [{ id: 'page-42', name: 'My Page', access_token: 'page-token-42' }],
            }),
            { status: 200 },
          ),
        )

      const cfg = { ...getOAuthConfig('facebook'), clientId: 'fb-cid', clientSecret: 'fb-csec' }
      const res = await exchangeCodeForTokens('facebook', cfg, 'fb-code', 'http://localhost/cb')

      expect(res.access_token).toBe('page-token-42')
      expect(res.refresh_token).toBe('long-user-token')
      expect(res.platform_user_id).toBe('page-42')
      expect(res.platform_username).toBe('My Page')

      expect(String(fetchMock.mock.calls[0][0])).toContain(
        'https://graph.facebook.com/v23.0/oauth/access_token?',
      )
      expect(String(fetchMock.mock.calls[1][0])).toContain('grant_type=fb_exchange_token')
      expect(String(fetchMock.mock.calls[2][0])).toContain('/me/accounts')
    })

    it('exchanges code for an Instagram Business account linked to a Page', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      fetchMock
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: 'short-user-token' }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ access_token: 'long-user-token', expires_in: 5184000 }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: [
                {
                  id: 'page-42',
                  name: 'My Page',
                  access_token: 'page-token-42',
                  instagram_business_account: { id: 'ig-99', username: 'my_ig' },
                },
              ],
            }),
            { status: 200 },
          ),
        )

      const cfg = { ...getOAuthConfig('instagram'), clientId: 'ig-cid', clientSecret: 'ig-csec' }
      const res = await exchangeCodeForTokens('instagram', cfg, 'ig-code', 'http://localhost/cb')

      expect(res.access_token).toBe('page-token-42')
      expect(res.platform_user_id).toBe('ig-99')
      expect(res.platform_username).toBe('my_ig')
    })

    it('explains when no Instagram Business account is linked to a Page', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      fetchMock
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: 'short-user-token' }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: 'long-user-token' }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ data: [{ id: 'page-1', name: 'Page', access_token: 'pt' }] }), {
            status: 200,
          }),
        )

      const cfg = { ...getOAuthConfig('instagram'), clientId: 'ig-cid', clientSecret: 'ig-csec' }
      const err = await exchangeCodeForTokens('instagram', cfg, 'ig-code', 'http://localhost/cb').catch(
        (e: unknown) => e
      )
      expect(err).toBeInstanceOf(OAuthAdapterError)
      expect((err as Error).message).toMatch(/No Instagram Business account/i)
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

    it('refreshes standard OAuth tokens and handles 401/403 expiry', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const cfg = { ...getOAuthConfig('youtube'), clientId: 'cid', clientSecret: 'csec' }

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'new-yt-acc', expires_in: 3600 }), {
          status: 200,
        }),
      )
      const ok = await refreshOAuthToken('youtube', cfg, 'old-ref')
      expect(ok).toEqual({ access_token: 'new-yt-acc', refresh_token: undefined, expires_in: 3600 })

      fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }))
      const expired = await refreshOAuthToken('youtube', cfg, 'revoked-ref')
      expect(expired).toEqual({ error: 401 })
    })

    it('refreshes Meta Page tokens by re-resolving the linked Page', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const cfg = { ...getOAuthConfig('instagram'), clientId: 'cid', clientSecret: 'csec' }

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'page-42',
                name: 'My Page',
                access_token: 'new-ig-acc',
                instagram_business_account: { id: 'ig-99', username: 'my_ig' },
              },
            ],
          }),
          { status: 200 },
        ),
      )
      const ok = await refreshOAuthToken('instagram', cfg, 'long-user-token', 'ig-99')
      expect(ok).toEqual({
        access_token: 'new-ig-acc',
        refresh_token: 'long-user-token',
        expires_in: 5184000,
      })
      expect(String(fetchMock.mock.calls[0][0])).toContain('/me/accounts')

      fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }))
      const expired = await refreshOAuthToken('instagram', cfg, 'revoked-ref', 'ig-99')
      expect(expired).toEqual({ error: 401 })
    })

    it('revokes tokens on all platforms', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))
      const cfg = { ...getOAuthConfig('facebook'), clientId: 'cid', clientSecret: 'csec' }

      await revokeTokenOnPlatform('tiktok', 'tok', cfg)
      expect(fetchMock).toHaveBeenLastCalledWith(
        'https://open.tiktokapis.com/v2/oauth/revoke/',
        expect.anything(),
      )

      await revokeTokenOnPlatform('youtube', 'tok', cfg)
      expect(fetchMock).toHaveBeenLastCalledWith(
        'https://oauth2.googleapis.com/revoke?token=tok',
        expect.objectContaining({ method: 'POST' }),
      )

      await revokeTokenOnPlatform('facebook', 'tok', cfg)
      expect(fetchMock).toHaveBeenLastCalledWith(
        'https://graph.facebook.com/v23.0/me/permissions?access_token=tok',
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
        new Response(JSON.stringify({ sub: 'li1', name: 'Jane Doe' })),
      )
      expect(await fetchPlatformUserProfile('linkedin', 't')).toEqual({
        platform_user_id: 'li1',
        platform_username: 'Jane Doe',
      })
      expect(fetchMock).toHaveBeenLastCalledWith(
        'https://api.linkedin.com/v2/userinfo',
        expect.objectContaining({ headers: { Authorization: 'Bearer t' } }),
      )

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'fb1', name: 'PageName' })))
      expect(await fetchPlatformUserProfile('facebook', 't')).toEqual({
        platform_user_id: 'fb1',
        platform_username: 'PageName',
      })
    })
  })
})

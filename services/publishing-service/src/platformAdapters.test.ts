import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Post, Channel, Platform } from '@postpilot/types'
import { getPlatformAdapter, type OAuthTokens } from './platformAdapters.js'

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    creator_id: 'creator-1',
    channel_id: 'channel-1',
    platform_post_id: 'plat-post-1',
    scheduled_at: new Date(),
    status: 'scheduled',
    retry_count: 0,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }
}

function makeChannel(platform: Platform, overrides: Partial<Channel> = {}): Channel {
  return {
    id: 'channel-1',
    creator_id: 'creator-1',
    platform,
    platform_user_id: 'plat-user-123',
    platform_username: 'testuser',
    token_vault_key: 'postpilot/channels/channel-1/tokens',
    token_expires_at: new Date(Date.now() + 3_600_000),
    status: 'active',
    post_count: 0,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }
}

const tokens: OAuthTokens = {
  access_token: 'access-tok-123',
  refresh_token: 'refresh-tok-456',
  expires_at: Date.now() + 3_600_000,
}

describe('platformAdapters', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.restoreAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('throws on unsupported platform', () => {
    expect(() => getPlatformAdapter('unknown' as Platform)).toThrow('unsupported platform')
  })

  describe('stub mode (default in test)', () => {
    const platforms: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook']

    it.each(platforms)('publishes, refreshes, revokes, and fetches metrics in stub mode for %s', async (platform) => {
      const adapter = getPlatformAdapter(platform)
      const post = makePost()
      const channel = makeChannel(platform)

      const pub = await adapter.publishPost(post, channel, tokens)
      expect(pub.platformPostId).toMatch(new RegExp(`^${platform}_`))
      expect(pub.publishedAt).toBeInstanceOf(Date)

      const refreshed = await adapter.refreshToken(channel, tokens.refresh_token)
      expect(refreshed.access_token).toMatch(new RegExp(`^${platform}_access_`))
      expect(refreshed.expires_at).toBeGreaterThan(Date.now())

      await expect(adapter.revokeToken(channel, tokens.access_token)).resolves.toBeUndefined()

      const metrics = await adapter.getMetrics(post, channel, tokens)
      expect(metrics).toEqual(expect.objectContaining({ views: 0, likes: 0 }))
    })
  })

  describe('production mode (real HTTP calls via fetch)', () => {
    beforeEach(() => {
      process.env.STUB_OAUTH = 'false'
    })

    it('TikTokAdapter publishes, refreshes, revokes, and fetches metrics via TikTok API', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('tiktok')
      const post = makePost()
      const channel = makeChannel('tiktok')

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { publish_id: 'tt-pub-99' } }), { status: 200 }),
      )
      const pub = await adapter.publishPost(post, channel, tokens)
      expect(pub.platformPostId).toBe('tt-pub-99')
      expect(fetchMock).toHaveBeenCalledWith(
        'https://open-api.tiktok.com/share/video/upload/',
        expect.objectContaining({ method: 'POST' }),
      )

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'tt-new-acc', refresh_token: 'tt-new-ref', expires_in: 7200 }), { status: 200 }),
      )
      const refreshed = await adapter.refreshToken(channel, tokens.refresh_token)
      expect(refreshed.access_token).toBe('tt-new-acc')
      expect(refreshed.refresh_token).toBe('tt-new-ref')

      fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }))
      await adapter.revokeToken(channel, tokens.access_token)
      expect(fetchMock).toHaveBeenCalledWith(
        'https://open.tiktokapis.com/v2/oauth/revoke/',
        expect.objectContaining({ method: 'POST' }),
      )

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              videos: [{ video_views: 1000, video_like_count: 100, video_comment_count: 10, video_share_count: 5 }],
            },
          }),
          { status: 200 },
        ),
      )
      const metrics = await adapter.getMetrics(post, channel, tokens)
      expect(metrics.views).toBe(1000)
      expect(metrics.likes).toBe(100)
      expect(metrics.engagement_rate).toBeCloseTo(0.115)
    })

    it('InstagramAdapter performs two-step container creation and publish', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('instagram')
      const post = makePost()
      const channel = makeChannel('instagram')

      fetchMock
        .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'ig-creation-1' }), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'ig-post-99' }), { status: 200 }))

      const pub = await adapter.publishPost(post, channel, tokens)
      expect(pub.platformPostId).toBe('ig-post-99')
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(fetchMock.mock.calls[0][0]).toContain('/media')
      expect(fetchMock.mock.calls[1][0]).toContain('/media_publish')
    })

    it('YouTubeAdapter publishes and fetches metrics', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('youtube')
      const post = makePost()
      const channel = makeChannel('youtube')

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'yt-vid-1' }), { status: 200 }))
      const pub = await adapter.publishPost(post, channel, tokens)
      expect(pub.platformPostId).toBe('yt-vid-1')

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [{ statistics: { viewCount: '500', likeCount: '50', commentCount: '5' } }],
          }),
          { status: 200 },
        ),
      )
      const metrics = await adapter.getMetrics(post, channel, tokens)
      expect(metrics.views).toBe(500)
      expect(metrics.likes).toBe(50)
      expect(metrics.comments).toBe(5)
    })

    it('LinkedInAdapter publishes UGC post and fetches metrics', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('linkedin')
      const post = makePost()
      const channel = makeChannel('linkedin')

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'urn:li:share:123' }), { status: 201 }))
      const pub = await adapter.publishPost(post, channel, tokens)
      expect(pub.platformPostId).toBe('urn:li:share:123')

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            elements: [{ totalShareStatistics: { impressionCount: 200, likeCount: 20, commentCount: 4, shareCount: 2 } }],
          }),
          { status: 200 },
        ),
      )
      const metrics = await adapter.getMetrics(post, channel, tokens)
      expect(metrics.views).toBe(200)
      expect(metrics.likes).toBe(20)
    })

    it('FacebookAdapter publishes feed post and fetches insights', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('facebook')
      const post = makePost()
      const channel = makeChannel('facebook')

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'fb-post-1' }), { status: 200 }))
      const pub = await adapter.publishPost(post, channel, tokens)
      expect(pub.platformPostId).toBe('fb-post-1')

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              { name: 'post_impressions', values: [{ value: 1000 }] },
              { name: 'post_engagement', values: [{ value: 50 }] },
            ],
          }),
          { status: 200 },
        ),
      )
      const metrics = await adapter.getMetrics(post, channel, tokens)
      expect(metrics.views).toBe(1000)
      expect(metrics.engagement_rate).toBeCloseTo(0.05)
    })

    it('InstagramAdapter refreshes by re-resolving the linked Page token', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('instagram')
      const channel = makeChannel('instagram', { platform_user_id: 'ig-99' })

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'page-42',
                name: 'My Page',
                access_token: 'fresh-page-token',
                instagram_business_account: { id: 'ig-99', username: 'my_ig' },
              },
            ],
          }),
          { status: 200 },
        ),
      )

      const refreshed = await adapter.refreshToken(channel, 'long-user-token')
      expect(refreshed.access_token).toBe('fresh-page-token')
      expect(refreshed.refresh_token).toBe('long-user-token')
      expect(String(fetchMock.mock.calls[0][0])).toContain(
        'https://graph.facebook.com/v23.0/me/accounts?',
      )
    })

    it('FacebookAdapter refreshes by re-resolving the Page token and fails if the Page is gone', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('facebook')
      const channel = makeChannel('facebook', { platform_user_id: 'page-42' })

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ id: 'page-42', name: 'My Page', access_token: 'fresh-fb-page-token' }],
          }),
          { status: 200 },
        ),
      )
      const refreshed = await adapter.refreshToken(channel, 'long-user-token')
      expect(refreshed.access_token).toBe('fresh-fb-page-token')
      expect(refreshed.refresh_token).toBe('long-user-token')

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ data: [] }), { status: 200 }),
      )
      await expect(adapter.refreshToken(channel, 'long-user-token')).rejects.toMatchObject({
        statusCode: 401,
      })
    })

    it('throws PlatformApiError with statusCode and Retry-After on HTTP errors', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch')
      const adapter = getPlatformAdapter('tiktok')
      const post = makePost()
      const channel = makeChannel('tiktok')

      fetchMock.mockResolvedValueOnce(
        new Response('rate limited', { status: 429, headers: { 'retry-after': '120' } }),
      )

      await expect(adapter.publishPost(post, channel, tokens)).rejects.toMatchObject({
        name: 'PlatformApiError',
        statusCode: 429,
        retryAfterSeconds: 120,
      })
    })
  })
})

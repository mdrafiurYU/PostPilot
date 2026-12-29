import { createLogger } from '@postpilot/logger'
const logger = createLogger('publishing-service')

// Platform adapters for publishing posts to social media platforms
// Each adapter implements the PlatformAdapter interface for a specific platform.

import type { Post, Channel, Platform } from '@postpilot/types'

export interface OAuthTokens {
  access_token: string
  refresh_token: string
  expires_at: number // unix timestamp ms
}

export interface PublishResult {
  platformPostId: string
  publishedAt: Date
}

export interface PlatformMetrics {
  views?: number
  likes?: number
  comments?: number
  shares?: number
  watch_time_seconds?: number
  engagement_rate?: number
}

export interface PlatformAdapter {
  publishPost(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PublishResult>
  refreshToken(channel: Channel, refreshToken: string): Promise<OAuthTokens>
  revokeToken(channel: Channel, accessToken: string): Promise<void>
  getMetrics(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PlatformMetrics>
}

// ─── PlatformApiError ──────────────────────────────────────────────────────

export class PlatformApiError extends Error {
  statusCode: number
  retryAfterSeconds?: number

  constructor(statusCode: number, message: string, retryAfterSeconds?: number) {
    super(message)
    this.name = 'PlatformApiError'
    this.statusCode = statusCode
    this.retryAfterSeconds = retryAfterSeconds
  }
}

// ─── HTTP client helper ────────────────────────────────────────────────────

async function platformFetch(
  url: string,
  options: RequestInit & { retries?: number } = {},
): Promise<Response> {
  const { retries = 3, ...fetchOptions } = options
  let lastError: unknown = null

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, fetchOptions)
      return res
    } catch (err) {
      lastError = err
      if (attempt < retries - 1) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt))
      }
    }
  }
  throw lastError
}

function isStubMode(): boolean {
  if (process.env.STUB_OAUTH === 'false') return false
  return process.env.NODE_ENV !== 'production' || process.env.STUB_OAUTH === 'true'
}

const DEFAULT_META_GRAPH_VERSION = 'v23.0'
const META_LONG_LIVED_TOKEN_TTL_SECONDS = 60 * 24 * 60 * 60

function metaGraphUrl(path: string): string {
  const version = process.env.META_GRAPH_API_VERSION ?? DEFAULT_META_GRAPH_VERSION
  return `https://graph.facebook.com/${version}/${path.replace(/^\//, '')}`
}

interface MetaPage {
  id?: string
  name?: string
  access_token?: string
  instagram_business_account?: { id?: string; username?: string }
}

/**
 * Meta channel tokens are Page tokens derived from a long-lived user token.
 * Re-resolve the Page token for the linked account using the stored user token.
 */
async function refreshMetaPageToken(
  platform: 'instagram' | 'facebook',
  channel: Channel,
  userAccessToken: string,
): Promise<OAuthTokens> {
  if (!userAccessToken) {
    throw new PlatformApiError(401, `${platform} token refresh requires a Meta user token`)
  }
  const fields =
    platform === 'instagram'
      ? 'id,name,access_token,instagram_business_account{id,username}'
      : 'id,name,access_token'
  const params = new URLSearchParams({ fields, limit: '100', access_token: userAccessToken })
  const res = await platformFetch(`${metaGraphUrl('me/accounts')}?${params.toString()}`)
  if (!res.ok) {
    throw new PlatformApiError(res.status, `${platform} token refresh failed`)
  }
  const data = (await res.json()) as { data?: MetaPage[] }
  const pages = data.data ?? []
  const page = pages.find((p) => {
    if (!p.access_token) return false
    return platform === 'instagram'
      ? p.instagram_business_account?.id === channel.platform_user_id
      : p.id === channel.platform_user_id
  })
  if (!page?.access_token) {
    throw new PlatformApiError(401, `${platform} Page is no longer available; re-authentication required`)
  }
  return {
    access_token: page.access_token,
    refresh_token: userAccessToken,
    expires_at: Date.now() + META_LONG_LIVED_TOKEN_TTL_SECONDS * 1000,
  }
}

// ─── TikTok Adapter ────────────────────────────────────────────────────────

class TikTokAdapter implements PlatformAdapter {
  async publishPost(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PublishResult> {
    if (isStubMode()) {
      logger.info(`[publishing-service] TikTok publishPost (stub): post=${post.id} channel=${channel.id}`)
      return {
        platformPostId: `tiktok_${crypto.randomUUID()}`,
        publishedAt: new Date(),
      }
    }

    // Production: POST https://open-api.tiktok.com/share/video/upload/
    const res = await platformFetch('https://open-api.tiktok.com/share/video/upload/', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source_info: { source: 'FILE' },
        post_info: { title: '', description: '' },
      }),
    })

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new PlatformApiError(res.status, `TikTok publish failed: ${body}`, res.headers.get('retry-after') ? parseInt(res.headers.get('retry-after')!, 10) : undefined)
    }

    const data = await res.json() as { data?: { publish_id?: string }; publish_id?: string }
    return {
      platformPostId: data.data?.publish_id ?? data.publish_id ?? `tiktok_${crypto.randomUUID()}`,
      publishedAt: new Date(),
    }
  }

  async refreshToken(channel: Channel, refreshToken: string): Promise<OAuthTokens> {
    if (isStubMode()) {
      logger.info(`[publishing-service] TikTok refreshToken (stub): channel=${channel.id}`)
      return {
        access_token: `tiktok_access_${crypto.randomUUID()}`,
        refresh_token: `tiktok_refresh_${crypto.randomUUID()}`,
        expires_at: Date.now() + 3600 * 1000,
      }
    }

    // Production: POST https://open.tiktokapis.com/v2/oauth/token/
    const res = await platformFetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_key: process.env.TIKTOK_CLIENT_ID ?? '',
        client_secret: process.env.TIKTOK_CLIENT_SECRET ?? '',
      }).toString(),
    })

    if (!res.ok) {
      throw new PlatformApiError(res.status, `TikTok token refresh failed`)
    }

    const raw = await res.json() as {
      access_token?: string
      refresh_token?: string
      expires_in?: number
      data?: { access_token?: string; refresh_token?: string; expires_in?: number }
    }
    const data = raw.data ?? raw
    if (!data.access_token) {
      throw new PlatformApiError(502, 'TikTok token refresh returned no access_token')
    }
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token ?? refreshToken,
      expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
    }
  }

  async revokeToken(channel: Channel, accessToken: string): Promise<void> {
    if (isStubMode()) {
      logger.info(`[publishing-service] TikTok revokeToken (stub): channel=${channel.id}`)
      return
    }

    // Production: POST https://open.tiktokapis.com/v2/oauth/revoke/
    await platformFetch('https://open.tiktokapis.com/v2/oauth/revoke/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_ID ?? '', token: accessToken }).toString(),
    })
  }

  async getMetrics(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PlatformMetrics> {
    if (isStubMode()) {
      logger.info(`[publishing-service] TikTok getMetrics (stub): post=${post.id}`)
      return { views: 0, likes: 0, comments: 0, shares: 0, watch_time_seconds: 0, engagement_rate: 0 }
    }

    // Production: GET https://open-api.tiktok.com/video/query/
    const res = await platformFetch(
      `https://open-api.tiktok.com/video/query/?fields=video_views,video_like_count,video_comment_count,video_share_count,watch_time_minutes&filter=video_id:${post.platform_post_id}`,
      { headers: { Authorization: `Bearer ${tokens.access_token}` } },
    )

    if (!res.ok) {
      throw new PlatformApiError(res.status, `TikTok metrics failed`)
    }

    const data = await res.json() as { data?: { videos?: Array<{ video_views?: number; video_like_count?: number; video_comment_count?: number; video_share_count?: number }> } }
    const video = data.data?.videos?.[0] ?? {}
    const views = Number(video.video_views ?? 0)
    const likes = Number(video.video_like_count ?? 0)
    const comments = Number(video.video_comment_count ?? 0)
    const shares = Number(video.video_share_count ?? 0)
    const engagement_rate = views > 0 ? (likes + comments + shares) / views : 0

    return { views, likes, comments, shares, engagement_rate }
  }
}

// ─── Instagram Adapter ─────────────────────────────────────────────────────

class InstagramAdapter implements PlatformAdapter {
  async publishPost(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PublishResult> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Instagram publishPost (stub): post=${post.id} channel=${channel.id}`)
      return {
        platformPostId: `instagram_${crypto.randomUUID()}`,
        publishedAt: new Date(),
      }
    }

    // Production: POST https://graph.facebook.com/v23.0/{ig-user-id}/media + publish
    const igUserId = channel.platform_user_id
    const res = await platformFetch(
      metaGraphUrl(`${igUserId}/media`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          image_url: '', // Would be set from adaptation S3 URL
          caption: '',
          access_token: tokens.access_token,
        }).toString(),
      },
    )

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new PlatformApiError(res.status, `Instagram publish failed: ${body}`)
    }

    const data = await res.json() as { id?: string }
    const creationId = data.id

    // Second step: publish the media
    const publishRes = await platformFetch(
      metaGraphUrl(`${igUserId}/media_publish`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          creation_id: creationId ?? '',
          access_token: tokens.access_token,
        }).toString(),
      },
    )

    if (!publishRes.ok) {
      throw new PlatformApiError(publishRes.status, `Instagram media publish failed`)
    }

    const publishData = await publishRes.json() as { id?: string }
    return {
      platformPostId: publishData.id ?? `instagram_${crypto.randomUUID()}`,
      publishedAt: new Date(),
    }
  }

  async refreshToken(channel: Channel, refreshToken: string): Promise<OAuthTokens> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Instagram refreshToken (stub): channel=${channel.id}`)
      return {
        access_token: `instagram_access_${crypto.randomUUID()}`,
        refresh_token: `instagram_refresh_${crypto.randomUUID()}`,
        expires_at: Date.now() + 3600 * 1000,
      }
    }

    // Production: re-resolve a fresh Page token for the linked Instagram account.
    return refreshMetaPageToken('instagram', channel, refreshToken)
  }

  async revokeToken(channel: Channel, accessToken: string): Promise<void> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Instagram revokeToken (stub): channel=${channel.id}`)
      return
    }

    // Production: DELETE https://graph.facebook.com/v23.0/me/permissions
    await platformFetch(`${metaGraphUrl('me/permissions')}?access_token=${accessToken}`, {
      method: 'DELETE',
    })
  }

  async getMetrics(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PlatformMetrics> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Instagram getMetrics (stub): post=${post.id}`)
      return { views: 0, likes: 0, comments: 0, shares: 0, engagement_rate: 0 }
    }

    // Production: GET https://graph.facebook.com/v23.0/{media-id}/insights
    const res = await platformFetch(
      `${metaGraphUrl(`${post.platform_post_id}/insights`)}?metric=impressions,reach,likes,comments,shares&access_token=${tokens.access_token}`,
    )

    if (!res.ok) {
      throw new PlatformApiError(res.status, `Instagram metrics failed`)
    }

    const data = (await res.json()) as {
      data?: Array<{ name: string; values?: Array<{ value?: number }> }>
    }
    const metrics: Record<string, number> = {}
    for (const m of data.data ?? []) {
      metrics[m.name] = Number(m.values?.[0]?.value ?? 0)
    }

    return {
      views: metrics.impressions,
      likes: metrics.likes,
      comments: metrics.comments,
      shares: metrics.shares,
      engagement_rate: metrics.reach > 0 ? (metrics.likes + metrics.comments + metrics.shares) / metrics.reach : 0,
    }
  }
}

// ─── YouTube Adapter ───────────────────────────────────────────────────────

class YouTubeAdapter implements PlatformAdapter {
  async publishPost(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PublishResult> {
    if (isStubMode()) {
      logger.info(`[publishing-service] YouTube publishPost (stub): post=${post.id} channel=${channel.id}`)
      return {
        platformPostId: `youtube_${crypto.randomUUID()}`,
        publishedAt: new Date(),
      }
    }

    // Production: POST https://www.googleapis.com/upload/youtube/v3/videos
    const res = await platformFetch('https://www.googleapis.com/upload/youtube/v3/videos?part=snippet,status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        snippet: { title: '', description: '' },
        status: { privacyStatus: 'public' },
      }),
    })

    if (!res.ok) {
      throw new PlatformApiError(res.status, `YouTube publish failed`)
    }

    const data = (await res.json()) as { id?: string }
    return {
      platformPostId: data.id ?? `youtube_${crypto.randomUUID()}`,
      publishedAt: new Date(),
    }
  }

  async refreshToken(channel: Channel, refreshToken: string): Promise<OAuthTokens> {
    if (isStubMode()) {
      logger.info(`[publishing-service] YouTube refreshToken (stub): channel=${channel.id}`)
      return {
        access_token: `youtube_access_${crypto.randomUUID()}`,
        refresh_token: `youtube_refresh_${crypto.randomUUID()}`,
        expires_at: Date.now() + 3600 * 1000,
      }
    }

    // Production: POST https://oauth2.googleapis.com/token with grant_type=refresh_token
    const res = await platformFetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: process.env.YOUTUBE_CLIENT_ID ?? '',
        client_secret: process.env.YOUTUBE_CLIENT_SECRET ?? '',
      }).toString(),
    })

    if (!res.ok) {
      throw new PlatformApiError(res.status, `YouTube token refresh failed`)
    }

    const data = (await res.json()) as { access_token: string; expires_in?: number }
    return {
      access_token: data.access_token,
      refresh_token: refreshToken,
      expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
    }
  }

  async revokeToken(channel: Channel, accessToken: string): Promise<void> {
    if (isStubMode()) {
      logger.info(`[publishing-service] YouTube revokeToken (stub): channel=${channel.id}`)
      return
    }

    // Production: POST https://oauth2.googleapis.com/revoke?token={accessToken}
    await platformFetch(`https://oauth2.googleapis.com/revoke?token=${accessToken}`, {
      method: 'POST',
    })
  }

  async getMetrics(post: Post, _channel: Channel, _tokens: OAuthTokens): Promise<PlatformMetrics> {
    if (isStubMode()) {
      logger.info(`[publishing-service] YouTube getMetrics (stub): post=${post.id}`)
      return { views: 0, likes: 0, comments: 0, watch_time_seconds: 0, engagement_rate: 0 }
    }

    // Production: GET https://www.googleapis.com/youtube/v3/videos?part=statistics
    const res = await platformFetch(
      `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${post.platform_post_id}&key=${process.env.YOUTUBE_API_KEY ?? ''}`,
    )

    if (!res.ok) {
      throw new PlatformApiError(res.status, `YouTube metrics failed`)
    }

    const data = (await res.json()) as {
      items?: Array<{ statistics?: Record<string, string | number> }>
    }
    const stats = data.items?.[0]?.statistics ?? {}
    const views = Number(stats.viewCount ?? 0)
    const likes = Number(stats.likeCount ?? 0)
    const comments = Number(stats.commentCount ?? 0)

    return {
      views,
      likes,
      comments,
      shares: 0,
      watch_time_seconds: 0,
      engagement_rate: views > 0 ? (likes + comments) / views : 0,
    }
  }
}

// ─── LinkedIn Adapter ──────────────────────────────────────────────────────

class LinkedInAdapter implements PlatformAdapter {
  async publishPost(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PublishResult> {
    if (isStubMode()) {
      logger.info(`[publishing-service] LinkedIn publishPost (stub): post=${post.id} channel=${channel.id}`)
      return {
        platformPostId: `linkedin_${crypto.randomUUID()}`,
        publishedAt: new Date(),
      }
    }

    // Production: POST https://api.linkedin.com/v2/ugcPosts
    const res = await platformFetch('https://api.linkedin.com/v2/ugcPosts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        author: `urn:li:person:${channel.platform_user_id}`,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': {
            shareCommentary: { text: '' },
            shareMediaCategory: 'NONE',
          },
        },
        visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'CONNECTIONS' },
      }),
    })

    if (!res.ok) {
      throw new PlatformApiError(res.status, `LinkedIn publish failed`)
    }

    const data = (await res.json()) as { id?: string }
    return {
      platformPostId: data.id ?? `linkedin_${crypto.randomUUID()}`,
      publishedAt: new Date(),
    }
  }

  async refreshToken(channel: Channel, refreshToken: string): Promise<OAuthTokens> {
    if (isStubMode()) {
      logger.info(`[publishing-service] LinkedIn refreshToken (stub): channel=${channel.id}`)
      return {
        access_token: `linkedin_access_${crypto.randomUUID()}`,
        refresh_token: `linkedin_refresh_${crypto.randomUUID()}`,
        expires_at: Date.now() + 3600 * 1000,
      }
    }

    // Production: POST https://www.linkedin.com/oauth/v2/accessToken with grant_type=refresh_token
    const res = await platformFetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: process.env.LINKEDIN_CLIENT_ID ?? '',
        client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? '',
      }).toString(),
    })

    if (!res.ok) {
      throw new PlatformApiError(res.status, `LinkedIn token refresh failed`)
    }

    const data = (await res.json()) as { access_token: string; expires_in?: number }
    return {
      access_token: data.access_token,
      refresh_token: refreshToken,
      expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
    }
  }

  async revokeToken(channel: Channel, accessToken: string): Promise<void> {
    if (isStubMode()) {
      logger.info(`[publishing-service] LinkedIn revokeToken (stub): channel=${channel.id}`)
      return
    }

    // Production: DELETE https://api.linkedin.com/v2/oauth2/authorization
    await platformFetch('https://api.linkedin.com/v2/oauth2/authorization', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  }

  async getMetrics(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PlatformMetrics> {
    if (isStubMode()) {
      logger.info(`[publishing-service] LinkedIn getMetrics (stub): post=${post.id}`)
      return { views: 0, likes: 0, comments: 0, shares: 0, engagement_rate: 0 }
    }

    // Production: GET https://api.linkedin.com/v2/organizationalEntityShareStatistics
    const res = await platformFetch(
      `https://api.linkedin.com/v2/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=urn:li:organization:${channel.platform_user_id}`,
      { headers: { Authorization: `Bearer ${tokens.access_token}` } },
    )

    if (!res.ok) {
      throw new PlatformApiError(res.status, `LinkedIn metrics failed`)
    }

    const data = await res.json() as {
      elements?: Array<{
        totalShareStatistics?: {
          impressionCount?: number
          likeCount?: number
          commentCount?: number
          shareCount?: number
        }
      }>
    }
    const stats = data.elements?.[0]?.totalShareStatistics ?? {}
    const views = Number(stats.impressionCount ?? 0)
    const likes = Number(stats.likeCount ?? 0)
    const comments = Number(stats.commentCount ?? 0)
    const shares = Number(stats.shareCount ?? 0)
    const engagement_rate = views > 0 ? (likes + comments + shares) / views : 0

    return { views, likes, comments, shares, engagement_rate }
  }
}

// ─── Facebook Adapter ──────────────────────────────────────────────────────

class FacebookAdapter implements PlatformAdapter {
  async publishPost(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PublishResult> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Facebook publishPost (stub): post=${post.id} channel=${channel.id}`)
      return {
        platformPostId: `facebook_${crypto.randomUUID()}`,
        publishedAt: new Date(),
      }
    }

    // Production: POST https://graph.facebook.com/v23.0/{page-id}/videos or /feed
    const res = await platformFetch(
      metaGraphUrl(`${channel.platform_user_id}/feed`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          message: '',
          access_token: tokens.access_token,
        }).toString(),
      },
    )

    if (!res.ok) {
      throw new PlatformApiError(res.status, `Facebook publish failed`)
    }

    const data = (await res.json()) as { id?: string }
    return {
      platformPostId: data.id ?? `facebook_${crypto.randomUUID()}`,
      publishedAt: new Date(),
    }
  }

  async refreshToken(channel: Channel, refreshToken: string): Promise<OAuthTokens> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Facebook refreshToken (stub): channel=${channel.id}`)
      return {
        access_token: `facebook_access_${crypto.randomUUID()}`,
        refresh_token: `facebook_refresh_${crypto.randomUUID()}`,
        expires_at: Date.now() + 3600 * 1000,
      }
    }

    // Production: re-resolve a fresh Page token for the linked Facebook Page.
    return refreshMetaPageToken('facebook', channel, refreshToken)
  }

  async revokeToken(channel: Channel, accessToken: string): Promise<void> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Facebook revokeToken (stub): channel=${channel.id}`)
      return
    }

    // Production: DELETE https://graph.facebook.com/v23.0/me/permissions
    await platformFetch(`${metaGraphUrl('me/permissions')}?access_token=${accessToken}`, {
      method: 'DELETE',
    })
  }

  async getMetrics(post: Post, channel: Channel, tokens: OAuthTokens): Promise<PlatformMetrics> {
    if (isStubMode()) {
      logger.info(`[publishing-service] Facebook getMetrics (stub): post=${post.id}`)
      return { views: 0, likes: 0, comments: 0, shares: 0, engagement_rate: 0 }
    }

    // Production: GET https://graph.facebook.com/v23.0/{post-id}/insights
    const res = await platformFetch(
      `${metaGraphUrl(`${post.platform_post_id}/insights`)}?metric=post_engagement,post_impressions&access_token=${tokens.access_token}`,
    )

    if (!res.ok) {
      throw new PlatformApiError(res.status, `Facebook metrics failed`)
    }

    const data = (await res.json()) as {
      data?: Array<{ name: string; values?: Array<{ value?: number }> }>
    }
    const metrics: Record<string, number> = {}
    for (const m of data.data ?? []) {
      metrics[m.name] = Number(m.values?.[0]?.value ?? 0)
    }

    return {
      views: metrics.post_impressions,
      likes: 0,
      comments: 0,
      shares: 0,
      engagement_rate: metrics.post_impressions > 0 ? metrics.post_engagement / metrics.post_impressions : 0,
    }
  }
}

// ─── Factory ───────────────────────────────────────────────────────────────

const adapters: Record<Platform, PlatformAdapter> = {
  tiktok: new TikTokAdapter(),
  instagram: new InstagramAdapter(),
  youtube: new YouTubeAdapter(),
  linkedin: new LinkedInAdapter(),
  facebook: new FacebookAdapter(),
}

export function getPlatformAdapter(platform: Platform): PlatformAdapter {
  const adapter = adapters[platform]
  if (!adapter) {
    throw new Error(`[platformAdapters] unsupported platform: ${platform}`)
  }
  return adapter
}

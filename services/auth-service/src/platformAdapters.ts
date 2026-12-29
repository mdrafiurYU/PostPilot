// OAuth configuration and real HTTP exchange/refresh/revoke per platform
// Credentials are read from environment variables at runtime.

import { createLogger } from '@postpilot/logger'
import type { Platform } from '@postpilot/types'

const logger = createLogger('auth-service')

const DEFAULT_META_GRAPH_VERSION = 'v23.0'
const META_LONG_LIVED_TOKEN_TTL_SECONDS = 60 * 24 * 60 * 60

function metaGraphVersion(): string {
  return process.env.META_GRAPH_API_VERSION ?? DEFAULT_META_GRAPH_VERSION
}

/** Graph API version can be overridden without a code change when Meta retires a version. */
export function metaGraphUrl(path: string): string {
  return `https://graph.facebook.com/${metaGraphVersion()}/${path.replace(/^\//, '')}`
}

function metaDialogUrl(): string {
  return `https://www.facebook.com/${metaGraphVersion()}/dialog/oauth`
}

export interface PlatformOAuthConfig {
  authorizationUrl: string
  tokenUrl: string
  scopes: string[]
  clientId: string
  clientSecret: string
  /** TikTok uses client_key on both the authorize and token endpoints. */
  clientIdParam: 'client_id' | 'client_key'
  scopeSeparator: ' ' | ','
  extraAuthorizationParams?: Record<string, string>
}

export interface TokenExchangeResult {
  access_token: string
  refresh_token: string
  expires_at: number
  platform_user_id: string
  platform_username: string
}

/** An OAuth failure whose message is safe and useful to show to the end user. */
export class OAuthAdapterError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OAuthAdapterError'
  }
}

export function isOAuthStubMode(): boolean {
  if (process.env.STUB_OAUTH === 'false') return false
  return process.env.NODE_ENV !== 'production' || process.env.STUB_OAUTH === 'true'
}

export function getOAuthConfig(platform: Platform): PlatformOAuthConfig {
  switch (platform) {
    case 'tiktok':
      return {
        authorizationUrl: 'https://www.tiktok.com/v2/auth/authorize/',
        tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
        scopes: ['user.info.basic', 'video.list', 'video.upload'],
        clientId: process.env.TIKTOK_CLIENT_ID ?? '',
        clientSecret: process.env.TIKTOK_CLIENT_SECRET ?? '',
        clientIdParam: 'client_key',
        scopeSeparator: ',',
      }

    case 'instagram':
      return {
        authorizationUrl: metaDialogUrl(),
        tokenUrl: metaGraphUrl('oauth/access_token'),
        scopes: [
          'instagram_basic',
          'instagram_content_publish',
          'pages_show_list',
          'pages_read_engagement',
          'business_management',
        ],
        clientId: process.env.INSTAGRAM_CLIENT_ID ?? '',
        clientSecret: process.env.INSTAGRAM_CLIENT_SECRET ?? '',
        clientIdParam: 'client_id',
        scopeSeparator: ' ',
      }

    case 'youtube':
      return {
        authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        scopes: [
          'https://www.googleapis.com/auth/youtube.upload',
          'https://www.googleapis.com/auth/youtube.readonly',
        ],
        clientId: process.env.YOUTUBE_CLIENT_ID ?? '',
        clientSecret: process.env.YOUTUBE_CLIENT_SECRET ?? '',
        clientIdParam: 'client_id',
        scopeSeparator: ' ',
        extraAuthorizationParams: {
          access_type: 'offline',
          prompt: 'consent',
          include_granted_scopes: 'true',
        },
      }

    case 'linkedin':
      return {
        authorizationUrl: 'https://www.linkedin.com/oauth/v2/authorization',
        tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
        scopes: ['openid', 'profile', 'w_member_social'],
        clientId: process.env.LINKEDIN_CLIENT_ID ?? '',
        clientSecret: process.env.LINKEDIN_CLIENT_SECRET ?? '',
        clientIdParam: 'client_id',
        scopeSeparator: ' ',
      }

    case 'facebook':
      return {
        authorizationUrl: metaDialogUrl(),
        tokenUrl: metaGraphUrl('oauth/access_token'),
        scopes: [
          'pages_show_list',
          'pages_read_engagement',
          'pages_manage_posts',
          'publish_video',
        ],
        clientId: process.env.FACEBOOK_CLIENT_ID ?? '',
        clientSecret: process.env.FACEBOOK_CLIENT_SECRET ?? '',
        clientIdParam: 'client_id',
        scopeSeparator: ' ',
      }

    default: {
      const _exhaustive: never = platform
      throw new Error(`[platformAdapters] unsupported platform: ${_exhaustive}`)
    }
  }
}

export function buildAuthorizationUrl(
  config: PlatformOAuthConfig,
  state: string,
  redirectUri: string,
): string {
  const params = new URLSearchParams({
    [config.clientIdParam]: config.clientId,
    redirect_uri: redirectUri,
    scope: config.scopes.join(config.scopeSeparator),
    response_type: 'code',
    state,
    ...config.extraAuthorizationParams,
  })
  return `${config.authorizationUrl}?${params.toString()}`
}

export async function fetchPlatformUserProfile(
  platform: Platform,
  accessToken: string,
  fallbackOpenId?: string,
): Promise<{ platform_user_id: string; platform_username: string }> {
  try {
    switch (platform) {
      case 'tiktok': {
        const res = await fetch(
          'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name',
          { headers: { Authorization: `Bearer ${accessToken}` } },
        )
        if (!res.ok) break
        const data = (await res.json()) as {
          data?: { user?: { open_id?: string; display_name?: string } }
        }
        return {
          platform_user_id: data.data?.user?.open_id ?? fallbackOpenId ?? `tiktok_${crypto.randomUUID()}`,
          platform_username: data.data?.user?.display_name ?? 'tiktok_user',
        }
      }

      case 'instagram': {
        const res = await fetch(
          `${metaGraphUrl('me')}?fields=id,username&access_token=${encodeURIComponent(accessToken)}`,
        )
        if (!res.ok) break
        const data = (await res.json()) as { id?: string; username?: string; name?: string }
        return {
          platform_user_id: data.id ?? `instagram_${crypto.randomUUID()}`,
          platform_username: data.username ?? data.name ?? 'instagram_user',
        }
      }

      case 'youtube': {
        const res = await fetch(
          'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
          { headers: { Authorization: `Bearer ${accessToken}` } },
        )
        if (!res.ok) break
        const data = (await res.json()) as {
          items?: Array<{ id?: string; snippet?: { title?: string } }>
        }
        const item = data.items?.[0]
        return {
          platform_user_id: item?.id ?? `youtube_${crypto.randomUUID()}`,
          platform_username: item?.snippet?.title ?? 'youtube_user',
        }
      }

      case 'linkedin': {
        const res = await fetch('https://api.linkedin.com/v2/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        if (!res.ok) break
        const data = (await res.json()) as {
          sub?: string
          name?: string
          given_name?: string
          family_name?: string
        }
        const fallbackName = `${data.given_name ?? ''} ${data.family_name ?? ''}`.trim()
        const fullName = data.name ?? fallbackName
        return {
          platform_user_id: data.sub ?? fallbackOpenId ?? `linkedin_${crypto.randomUUID()}`,
          platform_username: fullName || 'linkedin_user',
        }
      }

      case 'facebook': {
        const res = await fetch(
          `${metaGraphUrl('me')}?fields=id,name&access_token=${encodeURIComponent(accessToken)}`,
        )
        if (!res.ok) break
        const data = (await res.json()) as { id?: string; name?: string }
        return {
          platform_user_id: data.id ?? `facebook_${crypto.randomUUID()}`,
          platform_username: data.name ?? 'facebook_user',
        }
      }
    }
  } catch (err) {
    logger.warn({ err, platform }, 'failed to fetch platform user profile; using fallback')
  }

  return {
    platform_user_id: fallbackOpenId ?? `${platform}_user_${crypto.randomUUID()}`,
    platform_username: `${platform}_user`,
  }
}

interface MetaPage {
  id?: string
  name?: string
  access_token?: string
  instagram_business_account?: { id?: string; username?: string }
}

interface MetaAccount {
  access_token: string
  platform_user_id: string
  platform_username: string
}

/**
 * Meta publishing cannot target personal profiles: Facebook posts go to a
 * Page, and Instagram posts go to an Instagram Business account linked to a
 * Page. Resolve the Page (and its Page access token) using a user token.
 */
async function resolveMetaAccount(
  platform: 'instagram' | 'facebook',
  userAccessToken: string,
  preferredUserId?: string,
): Promise<MetaAccount> {
  const fields =
    platform === 'instagram'
      ? 'id,name,access_token,instagram_business_account{id,username}'
      : 'id,name,access_token'
  const params = new URLSearchParams({
    fields,
    limit: '100',
    access_token: userAccessToken,
  })
  const res = await fetch(`${metaGraphUrl('me/accounts')}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new OAuthAdapterError(
      `Failed to list Meta Pages for ${platform} (${res.status}): ${body}`,
    )
  }
  const data = (await res.json()) as { data?: MetaPage[] }
  const pages = data.data ?? []

  if (platform === 'instagram') {
    const page = pages.find((p) => {
      const ig = p.instagram_business_account
      if (!ig?.id || !p.access_token) return false
      return preferredUserId ? ig.id === preferredUserId : true
    })
    if (!page?.instagram_business_account?.id || !page.access_token) {
      throw new OAuthAdapterError(
        'No Instagram Business account linked to a Facebook Page was found. Link an Instagram professional account to a Facebook Page and try again.',
      )
    }
    return {
      access_token: page.access_token,
      platform_user_id: page.instagram_business_account.id,
      platform_username:
        page.instagram_business_account.username ?? page.name ?? 'instagram_user',
    }
  }

  const page = pages.find((p) => {
    if (!p.id || !p.access_token) return false
    return preferredUserId ? p.id === preferredUserId : true
  })
  if (!page?.id || !page.access_token) {
    throw new OAuthAdapterError(
      'No Facebook Page found for this account. Create or manage a Facebook Page and try again.',
    )
  }
  return {
    access_token: page.access_token,
    platform_user_id: page.id,
    platform_username: page.name ?? 'facebook_user',
  }
}

async function exchangeMetaLongLivedToken(
  platform: Platform,
  shortLivedToken: string,
  config: PlatformOAuthConfig,
): Promise<{ access_token: string; expires_in?: number }> {
  const params = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: config.clientId,
    client_secret: config.clientSecret,
    fb_exchange_token: shortLivedToken,
  })
  const response = await fetch(`${config.tokenUrl}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new OAuthAdapterError(
      `OAuth token exchange failed for ${platform} (${response.status}): ${body}`,
    )
  }
  const raw = (await response.json()) as {
    access_token?: string
    expires_in?: number
  }
  if (!raw.access_token) {
    throw new OAuthAdapterError(`OAuth token exchange for ${platform} returned no access_token`)
  }
  return { access_token: raw.access_token, expires_in: raw.expires_in }
}

export async function exchangeCodeForTokens(
  platform: Platform,
  config: PlatformOAuthConfig,
  code: string,
  redirectUri: string,
): Promise<TokenExchangeResult> {
  if (isOAuthStubMode()) {
    return {
      access_token: `stub_access_${crypto.randomUUID()}`,
      refresh_token: `stub_refresh_${crypto.randomUUID()}`,
      expires_at: Date.now() + 3600 * 1000,
      platform_user_id: `stub_user_${crypto.randomUUID()}`,
      platform_username: 'stub_username',
    }
  }

  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  })
  params.set(config.clientIdParam, config.clientId)
  params.set('client_secret', config.clientSecret)

  let response: Response
  if (platform === 'instagram' || platform === 'facebook') {
    // Meta's token endpoint expects a GET request with query parameters.
    response = await fetch(`${config.tokenUrl}?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    })
  } else {
    response = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: params.toString(),
    })
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new OAuthAdapterError(
      `OAuth token exchange failed for ${platform} (${response.status}): ${body}`,
    )
  }

  const raw = (await response.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    open_id?: string
    data?: {
      access_token?: string
      refresh_token?: string
      expires_in?: number
      open_id?: string
    }
  }

  const tokenData = raw.data ?? raw
  if (!tokenData.access_token) {
    throw new OAuthAdapterError(
      `OAuth token exchange for ${platform} returned no access_token`,
    )
  }

  if (platform === 'instagram' || platform === 'facebook') {
    // Exchange the short-lived user token for a long-lived one, then resolve
    // the Page/Instagram account and store its (long-lived) Page token.
    const longLived = await exchangeMetaLongLivedToken(platform, tokenData.access_token, config)
    const account = await resolveMetaAccount(platform, longLived.access_token)
    return {
      access_token: account.access_token,
      // Retain the long-lived user token so the Page token can be re-resolved.
      refresh_token: longLived.access_token,
      expires_at:
        Date.now() + (longLived.expires_in ?? META_LONG_LIVED_TOKEN_TTL_SECONDS) * 1000,
      platform_user_id: account.platform_user_id,
      platform_username: account.platform_username,
    }
  }

  const profile = await fetchPlatformUserProfile(
    platform,
    tokenData.access_token,
    tokenData.open_id,
  )
  const expiresIn = tokenData.expires_in ?? 3600

  return {
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token ?? '',
    expires_at: Date.now() + expiresIn * 1000,
    platform_user_id: profile.platform_user_id,
    platform_username: profile.platform_username,
  }
}

export async function revokeTokenOnPlatform(
  platform: Platform,
  accessToken: string,
  config?: PlatformOAuthConfig,
): Promise<void> {
  if (isOAuthStubMode()) {
    logger.info(`[auth-service] stub: revoking token for platform ${platform}`)
    return
  }

  const cfg = config ?? getOAuthConfig(platform)

  switch (platform) {
    case 'tiktok': {
      await fetch('https://open.tiktokapis.com/v2/oauth/revoke/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_key: cfg.clientId, token: accessToken }).toString(),
      })
      return
    }
    case 'youtube': {
      await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(accessToken)}`,
        { method: 'POST' },
      )
      return
    }
    case 'instagram':
    case 'facebook': {
      await fetch(
        `${metaGraphUrl('me/permissions')}?access_token=${encodeURIComponent(accessToken)}`,
        { method: 'DELETE' },
      )
      return
    }
    case 'linkedin': {
      await fetch('https://www.linkedin.com/oauth/v2/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          token: accessToken,
        }).toString(),
      })
      return
    }
  }
}

export async function refreshOAuthToken(
  platform: Platform,
  config: PlatformOAuthConfig,
  refreshToken: string,
  platformUserId?: string,
): Promise<{ access_token: string; refresh_token?: string; expires_in: number } | { error: 401 | 403 }> {
  if (isOAuthStubMode()) {
    return {
      access_token: `stub_access_${Date.now()}`,
      expires_in: 3600,
    }
  }

  if (platform === 'instagram' || platform === 'facebook') {
    if (!refreshToken) return { error: 401 }
    try {
      // The stored refresh token is the long-lived user token; use it to
      // re-resolve a fresh Page access token for the same Page/IG account.
      const account = await resolveMetaAccount(platform, refreshToken, platformUserId)
      return {
        access_token: account.access_token,
        refresh_token: refreshToken,
        expires_in: META_LONG_LIVED_TOKEN_TTL_SECONDS,
      }
    } catch (err) {
      logger.warn({ err, platform }, 'failed to refresh Meta Page token')
      return { error: 401 }
    }
  }

  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
  params.set(config.clientIdParam, config.clientId)
  params.set('client_secret', config.clientSecret)

  const response = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: params.toString(),
  })

  if (response.status === 401 || response.status === 403) {
    return { error: response.status }
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new OAuthAdapterError(
      `OAuth token refresh failed for ${platform} (${response.status}): ${body}`,
    )
  }

  const raw = (await response.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    data?: { access_token?: string; refresh_token?: string; expires_in?: number }
  }
  const data = raw.data ?? raw
  if (!data.access_token) {
    throw new OAuthAdapterError(
      `OAuth token refresh for ${platform} returned no access_token`,
    )
  }

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_in: data.expires_in ?? 3600,
  }
}

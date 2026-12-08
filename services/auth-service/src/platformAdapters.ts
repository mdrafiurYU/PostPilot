// OAuth configuration and real HTTP exchange/refresh/revoke per platform
// Credentials are read from environment variables at runtime.

import { createLogger } from '@postpilot/logger'
import type { Platform } from '@postpilot/types'

const logger = createLogger('auth-service')

export interface PlatformOAuthConfig {
  authorizationUrl: string
  tokenUrl: string
  scopes: string[]
  clientId: string
  clientSecret: string
}

export interface TokenExchangeResult {
  access_token: string
  refresh_token: string
  expires_at: number
  platform_user_id: string
  platform_username: string
}

export function isOAuthStubMode(): boolean {
  if (process.env.STUB_OAUTH === 'false') return false
  return process.env.NODE_ENV !== 'production' || process.env.STUB_OAUTH === 'true'
}

export function getOAuthConfig(platform: Platform): PlatformOAuthConfig {
  switch (platform) {
    case 'tiktok':
      return {
        authorizationUrl: 'https://www.tiktok.com/auth/authorize/',
        tokenUrl: 'https://open-api.tiktok.com/oauth/access_token/',
        scopes: ['user.info.basic', 'video.list', 'video.upload'],
        clientId: process.env.TIKTOK_CLIENT_ID ?? '',
        clientSecret: process.env.TIKTOK_CLIENT_SECRET ?? '',
      }

    case 'instagram':
      return {
        authorizationUrl: 'https://www.facebook.com/v18.0/dialog/oauth',
        tokenUrl: 'https://graph.facebook.com/v18.0/oauth/access_token',
        scopes: ['instagram_basic', 'instagram_content_publish', 'pages_read_engagement'],
        clientId: process.env.INSTAGRAM_CLIENT_ID ?? '',
        clientSecret: process.env.INSTAGRAM_CLIENT_SECRET ?? '',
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
      }

    case 'linkedin':
      return {
        authorizationUrl: 'https://www.linkedin.com/oauth/v2/authorization',
        tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
        scopes: ['r_liteprofile', 'w_member_social'],
        clientId: process.env.LINKEDIN_CLIENT_ID ?? '',
        clientSecret: process.env.LINKEDIN_CLIENT_SECRET ?? '',
      }

    case 'facebook':
      return {
        authorizationUrl: 'https://www.facebook.com/v18.0/dialog/oauth',
        tokenUrl: 'https://graph.facebook.com/v18.0/oauth/access_token',
        scopes: ['pages_manage_posts', 'pages_read_engagement', 'publish_video'],
        clientId: process.env.FACEBOOK_CLIENT_ID ?? '',
        clientSecret: process.env.FACEBOOK_CLIENT_SECRET ?? '',
      }

    default: {
      const _exhaustive: never = platform
      throw new Error(`[platformAdapters] unsupported platform: ${_exhaustive}`)
    }
  }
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
          'https://open.tiktok.com/v2/user/info/?fields=open_id,display_name',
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
          `https://graph.facebook.com/v18.0/me?fields=id,username&access_token=${encodeURIComponent(accessToken)}`,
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
        const res = await fetch('https://api.linkedin.com/v2/me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        if (!res.ok) break
        const data = (await res.json()) as {
          id?: string
          localizedFirstName?: string
          localizedLastName?: string
        }
        const fullName = `${data.localizedFirstName ?? ''} ${data.localizedLastName ?? ''}`.trim()
        return {
          platform_user_id: data.id ?? `linkedin_${crypto.randomUUID()}`,
          platform_username: fullName || 'linkedin_user',
        }
      }

      case 'facebook': {
        const res = await fetch(
          `https://graph.facebook.com/v18.0/me?fields=id,name&access_token=${encodeURIComponent(accessToken)}`,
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
    client_id: config.clientId,
    client_secret: config.clientSecret,
  })
  if (platform === 'tiktok') {
    params.set('client_key', config.clientId)
  }

  const response = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: params.toString(),
  })

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(`OAuth token exchange failed for ${platform} (${response.status}): ${body}`)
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
    throw new Error(`OAuth token exchange for ${platform} returned no access_token`)
  }

  const profile = await fetchPlatformUserProfile(platform, tokenData.access_token, tokenData.open_id)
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
      await fetch('https://open-api.tiktok.com/oauth/revoke/', {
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
        `https://graph.facebook.com/v18.0/me/permissions?access_token=${encodeURIComponent(accessToken)}`,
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
): Promise<{ access_token: string; refresh_token?: string; expires_in: number } | { error: 401 | 403 }> {
  if (isOAuthStubMode()) {
    return {
      access_token: `stub_access_${Date.now()}`,
      expires_in: 3600,
    }
  }

  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  })
  if (platform === 'tiktok') {
    params.set('client_key', config.clientId)
  }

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
    throw new Error(`OAuth token refresh failed for ${platform} (${response.status}): ${body}`)
  }

  const raw = (await response.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    data?: { access_token?: string; refresh_token?: string; expires_in?: number }
  }
  const data = raw.data ?? raw
  if (!data.access_token) {
    throw new Error(`OAuth token refresh for ${platform} returned no access_token`)
  }

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_in: data.expires_in ?? 3600,
  }
}

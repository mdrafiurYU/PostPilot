import { createLogger, requestIdMiddleware } from '@postpilot/logger'
const logger = createLogger('auth-service')

// Auth Service — Express HTTP server
// Manages user registration, OAuth 2.0 connect/callback flows, automatic token refresh, and channel disconnect.

import { randomBytes } from 'crypto'
import express, { type Express } from 'express'
import type { Request, Response } from 'express'
import type { Platform } from '@postpilot/types'
import { SignupRequestSchema, LoginRequestSchema } from '@postpilot/contracts'
import bcrypt from 'bcryptjs'
import {
  buildAuthorizationUrl,
  getOAuthConfig,
  exchangeCodeForTokens,
  revokeTokenOnPlatform,
  isOAuthStubMode,
  OAuthAdapterError,
} from './platformAdapters.js'
import { storeTokens, getTokens, deleteTokens } from './vault.js'
import {
  insertChannel,
  getChannelById,
  getChannelsByCreator,
  getChannelsByCreatorAndPlatform,
  updateChannelStatus,
  cancelPostsByChannel,
  createUserWithEmail,
  getUserByEmail,
  getUserById,
  updateUserProfile,
  updateUserEmail,
  deleteUser,
  updateUserPassword,
  markEmailVerified,
  insertEmailVerificationToken,
  consumeEmailVerificationToken,
  deleteEmailVerificationTokens,
  insertPasswordResetToken,
  consumePasswordResetToken,
  deletePasswordResetTokens,
  getBrandVoice,
  upsertBrandVoice,
  createWorkspace,
  getWorkspacesForUser,
  getWorkspaceMembers,
  getWorkspaceMembership,
  isWorkspaceMember,
  createWorkspaceInvite,
  getWorkspaceInviteByToken,
  acceptWorkspaceInvite,
  createApprovalRequest,
  getApprovalByToken,
  respondToApproval,
  getApprovalsByCreator,
  withdrawApproval,
  type BrandVoice,
  type User,
  pingDatabase,
  closePool,
} from './db.js'
import { pingRedis, closeHealthRedis } from '@postpilot/queue'
import { startTokenRefreshJob } from './tokenRefresh.js'
import { publishEvent, disconnect } from './messageBus.js'
import { setOAuthState, popOAuthState } from './oauthStateStore.js'
import {
  generateToken,
  hashToken,
  EMAIL_VERIFICATION_TTL_MS,
  PASSWORD_RESET_TTL_MS,
} from './tokens.js'
import { sendVerificationEmail, sendPasswordResetEmail } from './mailer.js'

const app: Express = express()
app.use(express.json())
app.use(requestIdMiddleware(logger))

const VALID_PLATFORMS = new Set<Platform>([
  'tiktok',
  'instagram',
  'youtube',
  'linkedin',
  'facebook',
])

const MAX_CHANNELS_PER_PLATFORM = 10

const PLATFORM_LABELS: Record<Platform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
}

const WEB_APP_URL = process.env.WEB_APP_URL ?? 'http://localhost:3001'

/**
 * Public base URL that OAuth providers redirect back to. In production this
 * must be the API gateway (the only internet-facing API service), because the
 * provider redirects the user's browser here directly.
 */
function oauthCallbackBaseUrl(): string {
  const base =
    process.env.OAUTH_CALLBACK_BASE_URL ?? process.env.BASE_URL ?? 'http://localhost:3004'
  return base.replace(/\/+$/, '')
}

function oauthRedirectUri(platform: Platform): string {
  return `${oauthCallbackBaseUrl()}/auth/${platform}/callback`
}

/** Redirect the browser back to the web app's OAuth callback page. */
function webCallbackRedirect(
  res: Response,
  platform: string,
  params: Record<string, string>,
): void {
  const query = new URLSearchParams(params).toString()
  res.redirect(`${WEB_APP_URL}/auth/${platform}/callback?${query}`)
}

function isPlatform(value: string): value is Platform {
  return VALID_PLATFORMS.has(value as Platform)
}

const PASSWORD_MIN_LENGTH = 6

/** Public user shape — never includes credentials. */
function toProfile(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatar_url: user.avatar_url,
    email_verified: user.email_verified,
    email_verified_at: user.email_verified_at,
    created_at: user.created_at,
    updated_at: user.updated_at,
  }
}

/** Issue (and email) a fresh verification token, replacing older ones. */
async function issueVerificationEmail(user: User): Promise<void> {
  await deleteEmailVerificationTokens(user.id)
  const token = generateToken()
  await insertEmailVerificationToken(
    user.id,
    hashToken(token),
    new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
  )
  await sendVerificationEmail(user.email, token)
}

// In production, throttle outbound account emails per address. Always return
// the same generic response so callers can't probe which emails exist.
const EMAIL_COOLDOWN_MS = 60_000
const lastEmailSentAt = new Map<string, number>()

function isEmailThrottled(email: string): boolean {
  if (process.env.NODE_ENV !== 'production') return false
  const last = lastEmailSentAt.get(email) ?? 0
  if (Date.now() - last < EMAIL_COOLDOWN_MS) return true
  lastEmailSentAt.set(email, Date.now())
  return false
}

// ─── POST /auth/signup ─────────────────────────────────────────────────────────
// Creates a new user account with email/password.
app.post('/auth/signup', async (req: Request, res: Response) => {
  const body = req.body as { email?: string; password?: string; name?: string }

  if (!body.email || !body.password) {
    return res.status(400).json({ error: 'Email and password are required' })
  }

  const parsed = SignupRequestSchema.safeParse(body)
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' })
  }
  const { email, password, name } = parsed.data

  try {
    // Check for existing user
    const existing = await getUserByEmail(email)
    if (existing) {
      return res.status(409).json({ error: 'Email already registered' })
    }

    // Create user
    const user = await createUserWithEmail(email, password, name)

    // Send the verification email. Signup still succeeds if email fails.
    try {
      await issueVerificationEmail(user)
    } catch (err) {
      logger.error({ err, email }, 'failed to send verification email')
    }

    // Return safe user data (no password hash)
    const { password_hash: _password_hash, ...safeUser } = user
    return res.status(201).json({ user: safeUser })
  } catch (err) {
    logger.error({ err, email }, 'signup failed')
    return res.status(500).json({ error: 'Failed to create user' })
  }
})

// ─── POST /auth/login ─────────────────────────────────────────────────────────
// Verifies email/password and returns user info (no JWT). NextAuth will create session.
app.post('/auth/login', async (req: Request, res: Response) => {
  const body = req.body as { email?: string; password?: string }

  if (!body.email || !body.password) {
    return res.status(400).json({ error: 'Email and password are required' })
  }

  const parsed = LoginRequestSchema.safeParse(body)
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' })
  }
  const { email, password } = parsed.data

  try {
    const user = await getUserByEmail(email)
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' })
    }

    // Verify password
    const passwordValid = await bcrypt.compare(password, user.password_hash)
    if (!passwordValid) {
      return res.status(401).json({ error: 'Invalid credentials' })
    }

    // Return user data (no password hash)
    const { password_hash: _password_hash, ...safeUser } = user
    return res.json({ user: safeUser })
  } catch (err) {
    logger.error({ err, email }, 'login failed')
    return res.status(500).json({ error: 'Login failed' })
  }
})

// ─── Account management: profile, password change, verification, reset ───────
// The API gateway validates the JWT and forwards the creator id as
// x-creator-id; when present it must match the :id being modified.

function forbiddenIfMismatched(req: Request, id: string): boolean {
  const authId = req.headers['x-creator-id']
  return typeof authId === 'string' && authId.length > 0 && authId !== id
}

// GET /auth/users/:id — profile
app.get('/auth/users/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  if (forbiddenIfMismatched(req, id)) return res.status(403).json({ error: 'Forbidden' })

  const user = await getUserById(id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  return res.status(200).json(toProfile(user))
})

// PATCH /auth/users/:id — update profile (name, avatar_url)
app.patch('/auth/users/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  if (forbiddenIfMismatched(req, id)) return res.status(403).json({ error: 'Forbidden' })

  const { name, avatar_url } = req.body as { name?: unknown; avatar_url?: unknown }
  if (name !== undefined && (typeof name !== 'string' || name.length > 100)) {
    return res.status(422).json({ error: 'name must be a string of at most 100 characters' })
  }
  if (
    avatar_url !== undefined &&
    avatar_url !== null &&
    (typeof avatar_url !== 'string' || avatar_url.length > 500)
  ) {
    return res.status(422).json({ error: 'avatar_url must be a string of at most 500 characters' })
  }

  const user = await getUserById(id)
  if (!user) return res.status(404).json({ error: 'User not found' })

  const trimmed = typeof name === 'string' ? name.trim() : ''
  const nextName = name !== undefined ? (trimmed.length > 0 ? trimmed : null) : user.name
  const nextAvatar =
    avatar_url === null || avatar_url === ''
      ? null
      : typeof avatar_url === 'string'
        ? avatar_url.trim()
        : user.avatar_url

  const updated = await updateUserProfile(id, nextName, nextAvatar)
  if (!updated) return res.status(404).json({ error: 'User not found' })
  return res.status(200).json(toProfile(updated))
})

// POST /auth/users/:id/email — change the account email (requires password)
// The new address must be re-verified.
app.post('/auth/users/:id/email', async (req: Request, res: Response) => {
  const { id } = req.params
  if (forbiddenIfMismatched(req, id)) return res.status(403).json({ error: 'Forbidden' })

  const { new_email, current_password } = req.body as {
    new_email?: string
    current_password?: string
  }

  if (!new_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(new_email)) {
    return res.status(400).json({ error: 'A valid new_email is required' })
  }
  if (!current_password) {
    return res.status(400).json({ error: 'current_password is required' })
  }

  const user = await getUserById(id)
  if (!user) return res.status(404).json({ error: 'User not found' })

  const valid = await bcrypt.compare(current_password, user.password_hash)
  if (!valid) return res.status(401).json({ error: 'Current password is incorrect' })

  if (new_email.toLowerCase() === user.email.toLowerCase()) {
    return res.status(400).json({ error: 'New email must differ from the current email' })
  }

  const existing = await getUserByEmail(new_email)
  if (existing) return res.status(409).json({ error: 'Email already registered' })

  const updated = await updateUserEmail(id, new_email)
  if (!updated) return res.status(404).json({ error: 'User not found' })

  try {
    await issueVerificationEmail(updated)
  } catch (err) {
    logger.error({ err, email: new_email }, 'failed to send verification email after email change')
  }

  return res.status(200).json(toProfile(updated))
})

// DELETE /auth/users/:id — permanently delete the account (requires password)
app.delete('/auth/users/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  if (forbiddenIfMismatched(req, id)) return res.status(403).json({ error: 'Forbidden' })

  const { password } = req.body as { password?: string }
  if (!password) return res.status(400).json({ error: 'password is required' })

  const user = await getUserById(id)
  if (!user) return res.status(404).json({ error: 'User not found' })

  const valid = await bcrypt.compare(password, user.password_hash)
  if (!valid) return res.status(401).json({ error: 'Password is incorrect' })

  await deleteUser(id)
  logger.info(`[auth-service] account deleted: ${id}`)
  return res.status(204).send()
})

// POST /auth/users/:id/password — change password (requires the current one)
app.post('/auth/users/:id/password', async (req: Request, res: Response) => {
  const { id } = req.params
  if (forbiddenIfMismatched(req, id)) return res.status(403).json({ error: 'Forbidden' })

  const { current_password, new_password } = req.body as {
    current_password?: string
    new_password?: string
  }

  if (!current_password || !new_password) {
    return res.status(400).json({ error: 'current_password and new_password are required' })
  }
  if (new_password.length < PASSWORD_MIN_LENGTH) {
    return res.status(400).json({ error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters` })
  }

  const user = await getUserById(id)
  if (!user) return res.status(404).json({ error: 'User not found' })

  const valid = await bcrypt.compare(current_password, user.password_hash)
  if (!valid) return res.status(401).json({ error: 'Current password is incorrect' })

  await updateUserPassword(id, await bcrypt.hash(new_password, 10))
  return res.status(204).send()
})

// POST /auth/forgot-password — always returns the same generic response
app.post('/auth/forgot-password', async (req: Request, res: Response) => {
  const { email } = req.body as { email?: string }
  const generic = {
    message: 'If an account exists for that email, a password reset link has been sent.',
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'A valid email is required' })
  }

  try {
    const user = await getUserByEmail(email)
    if (user && !isEmailThrottled(email)) {
      await deletePasswordResetTokens(user.id)
      const token = generateToken()
      await insertPasswordResetToken(
        user.id,
        hashToken(token),
        new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      )
      await sendPasswordResetEmail(user.email, token)
    }
  } catch (err) {
    logger.error({ err, email }, 'forgot-password failed')
    // Fall through to the generic response so the outcome isn't leaked.
  }

  return res.status(200).json(generic)
})

// POST /auth/reset-password — consume a reset token and set a new password
app.post('/auth/reset-password', async (req: Request, res: Response) => {
  const { token, new_password } = req.body as { token?: string; new_password?: string }

  if (!token) return res.status(400).json({ error: 'token is required' })
  if (!new_password || new_password.length < PASSWORD_MIN_LENGTH) {
    return res.status(400).json({ error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters` })
  }

  const userId = await consumePasswordResetToken(hashToken(token))
  if (!userId) {
    return res.status(400).json({ error: 'Invalid or expired reset token' })
  }

  await updateUserPassword(userId, await bcrypt.hash(new_password, 10))
  await deletePasswordResetTokens(userId)
  return res.status(200).json({ message: 'Password updated. You can now sign in.' })
})

// POST /auth/verify-email — consume a verification token
app.post('/auth/verify-email', async (req: Request, res: Response) => {
  const { token } = req.body as { token?: string }
  if (!token) return res.status(400).json({ error: 'token is required' })

  const userId = await consumeEmailVerificationToken(hashToken(token))
  if (!userId) {
    return res.status(400).json({ error: 'Invalid or expired verification token' })
  }

  await markEmailVerified(userId)
  return res.status(200).json({ verified: true })
})

// POST /auth/resend-verification — always returns the same generic response
app.post('/auth/resend-verification', async (req: Request, res: Response) => {
  const { email } = req.body as { email?: string }
  const generic = {
    message: 'If an unverified account exists for that email, a verification link has been sent.',
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'A valid email is required' })
  }

  try {
    const user = await getUserByEmail(email)
    if (user && !user.email_verified && !isEmailThrottled(email)) {
      await issueVerificationEmail(user)
    }
  } catch (err) {
    logger.error({ err, email }, 'resend-verification failed')
  }

  return res.status(200).json(generic)
})

// ─── POST /auth/:platform/connect ──────────────────────────────────────────
// Returns the platform's OAuth authorization URL for the authenticated creator.
// The creator id comes from the gateway's signed x-creator-id header so a
// caller cannot bind a channel to someone else's account.
app.post('/auth/:platform/connect', async (req: Request, res: Response) => {
  const { platform } = req.params
  const headerCreatorId = req.headers['x-creator-id']
  const creatorId = typeof headerCreatorId === 'string' ? headerCreatorId : ''

  if (!isPlatform(platform)) {
    return res.status(400).json({ error: `Unsupported platform: ${platform}` })
  }

  if (!creatorId) {
    return res.status(401).json({ error: 'Missing creator identity' })
  }

  // Enforce per-platform channel limit
  const existing = await getChannelsByCreatorAndPlatform(creatorId, platform)
  if (existing.length >= MAX_CHANNELS_PER_PLATFORM) {
    return res.status(422).json({
      error: `Maximum of ${MAX_CHANNELS_PER_PLATFORM} channels per platform reached`,
    })
  }

  const config = getOAuthConfig(platform)
  if (!isOAuthStubMode() && (!config.clientId || !config.clientSecret)) {
    return res.status(503).json({
      error: `${PLATFORM_LABELS[platform]} OAuth is not configured yet. Add the app credentials on the server and try again.`,
    })
  }

  const state = crypto.randomUUID()
  await setOAuthState(state, { creatorId, platform })

  const url = buildAuthorizationUrl(config, state, oauthRedirectUri(platform))
  return res.status(200).json({ url })
})

// ─── GET /auth/:platform/callback ──────────────────────────────────────────
// Exchanges the authorization code for tokens and creates a Channel record.
// Query params: code, state
app.get('/auth/:platform/callback', async (req: Request, res: Response) => {
  const { platform } = req.params
  const { code, state } = req.query as Record<string, string | undefined>

  if (!isPlatform(platform)) {
    return res.status(400).json({ error: `Unsupported platform: ${platform}` })
  }

  if (!state) {
    return webCallbackRedirect(res, platform, { error: 'Missing state parameter (CSRF check failed)' })
  }

  const stateData = await popOAuthState(state)
  if (!stateData) {
    return webCallbackRedirect(res, platform, { error: 'Invalid state parameter (CSRF check failed)' })
  }

  if (stateData.platform !== platform) {
    return webCallbackRedirect(res, platform, { error: 'State platform mismatch' })
  }

  if (!code) {
    return webCallbackRedirect(res, platform, { error: 'Authorization code is missing' })
  }

  const config = getOAuthConfig(platform)
  const redirectUri = oauthRedirectUri(platform)

  let tokenResponse: Awaited<ReturnType<typeof exchangeCodeForTokens>>
  try {
    tokenResponse = await exchangeCodeForTokens(platform, config, code, redirectUri)
  } catch (err) {
    logger.error({ err, platform }, 'OAuth token exchange failed')
    const message =
      err instanceof OAuthAdapterError ? err.message : 'OAuth token exchange failed'
    return webCallbackRedirect(res, platform, { error: message })
  }

  const channelId = crypto.randomUUID()
  const vaultKey = `postpilot/channels/${channelId}/tokens`
  const now = new Date()
  const expiresAt = new Date(tokenResponse.expires_at)

  let channel
  try {
    // Store tokens in the vault — never in the channels table.
    await storeTokens(vaultKey, {
      access_token: tokenResponse.access_token,
      refresh_token: tokenResponse.refresh_token,
      expires_at: tokenResponse.expires_at,
    })

    channel = await insertChannel({
      id: channelId,
      creator_id: stateData.creatorId,
      platform,
      platform_user_id: tokenResponse.platform_user_id,
      platform_username: tokenResponse.platform_username,
      token_vault_key: vaultKey,
      token_expires_at: expiresAt,
      status: 'active',
      post_count: 0,
      created_at: now,
      updated_at: now,
    })
  } catch (err) {
    logger.error({ err, platform, creatorId: stateData.creatorId }, 'failed to save connected channel')
    return webCallbackRedirect(res, platform, {
      error: 'Failed to save the channel connection. Please try again.',
    })
  }

  return webCallbackRedirect(res, platform, {
    connected: '1',
    username: channel.platform_username,
  })
})

// ─── GET /channels?creator_id= ─────────────────────────────────────────────
// Lists a creator's connected channels.
app.get('/channels', async (req: Request, res: Response) => {
  const { creator_id } = req.query as Record<string, string | undefined>

  if (typeof creator_id !== 'string' || !creator_id) {
    return res.status(422).json({ error: 'creator_id is required' })
  }

  const channels = await getChannelsByCreator(creator_id)
  return res.status(200).json(channels)
})

// ─── DELETE /channels/:id ──────────────────────────────────────────────────
// Disconnects a channel: revokes tokens, deletes vault entry, cancels posts.
app.delete('/channels/:id', async (req: Request, res: Response) => {
  const { id } = req.params

  const channel = await getChannelById(id)
  if (!channel) {
    return res.status(404).json({ error: 'Channel not found' })
  }

  // Revoke tokens via platform
  try {
    const tokens = await getTokens(channel.token_vault_key)
    await revokeTokenOnPlatform(channel.platform, tokens.access_token)
  } catch (err) {
    // Log but don't block disconnect if vault/revoke fails
    logger.error({ err, channelId: id }, 'failed to revoke tokens for channel')
  }

  // Delete vault entry
  await deleteTokens(channel.token_vault_key)

  // Cancel all draft/scheduled posts for this channel
  await cancelPostsByChannel(id)

  // Mark channel as disconnected
  await updateChannelStatus(id, 'disconnected')

  return res.status(204).send()
})

// ─── Health check ─────────────────────────────────────────────────────────
// ─── Readiness check ─────────────────────────────────────────────────────
// Verifies the service can reach its database (Cloud Run readiness probe).
// ─── Brand voice ───────────────────────────────────────────────────────────

const EMOJI_POLICIES = new Set(['never', 'sparingly', 'freely'])

function parseStringArray(value: unknown, maxItems: number, maxLength: number): string[] | null {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > maxItems) return null

  const items: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return null
    const trimmed = item.trim()
    if (!trimmed || trimmed.length > maxLength) return null
    items.push(trimmed)
  }
  return items
}

app.get('/brand-voices/:creatorId', async (req: Request, res: Response) => {
  const { creatorId } = req.params
  const headerCreatorId = req.headers['x-creator-id']
  if (typeof headerCreatorId === 'string' && headerCreatorId && headerCreatorId !== creatorId) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const voice = await getBrandVoice(creatorId)
  return res.status(200).json(
    voice ?? {
      creator_id: creatorId,
      tone: 'professional',
      description: null,
      banned_words: [],
      emoji_policy: 'sparingly',
      example_captions: [],
      updated_at: null,
    },
  )
})

app.put('/brand-voices/:creatorId', async (req: Request, res: Response) => {
  const { creatorId } = req.params
  const headerCreatorId = req.headers['x-creator-id']
  if (typeof headerCreatorId === 'string' && headerCreatorId && headerCreatorId !== creatorId) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const user = await getUserById(creatorId)
  if (!user) return res.status(404).json({ error: 'Creator not found' })

  const { tone, description, banned_words, emoji_policy, example_captions } = req.body as {
    tone?: unknown
    description?: unknown
    banned_words?: unknown
    emoji_policy?: unknown
    example_captions?: unknown
  }

  if (typeof tone !== 'string' || !tone.trim() || tone.length > 50) {
    return res.status(422).json({ error: 'tone must be a string up to 50 characters' })
  }
  if (description != null && (typeof description !== 'string' || description.length > 1000)) {
    return res.status(422).json({ error: 'description must be a string up to 1000 characters' })
  }
  const banned = parseStringArray(banned_words, 50, 50)
  if (!banned) {
    return res.status(422).json({ error: 'banned_words must be an array of up to 50 short strings' })
  }
  if (typeof emoji_policy !== 'string' || !EMOJI_POLICIES.has(emoji_policy)) {
    return res.status(422).json({ error: 'emoji_policy must be never, sparingly or freely' })
  }
  const examples = parseStringArray(example_captions, 5, 500)
  if (!examples) {
    return res.status(422).json({ error: 'example_captions must be an array of up to 5 strings' })
  }

  const saved = await upsertBrandVoice(creatorId, {
    tone: tone.trim(),
    description: typeof description === 'string' ? description.trim() || null : null,
    banned_words: banned,
    emoji_policy: emoji_policy as BrandVoice['emoji_policy'],
    example_captions: examples,
  })
  return res.status(200).json(saved)
})

// ─── Workspaces ────────────────────────────────────────────────────────────

function requireCreatorHeader(req: Request, res: Response): string | null {
  const header = req.headers['x-creator-id']
  if (typeof header !== 'string' || !header) {
    res.status(401).json({ error: 'Missing creator identity' })
    return null
  }
  return header
}

/** The signed-in user, independent of the active workspace scope. */
function requireUserIdHeader(req: Request, res: Response): string | null {
  const header = req.headers['x-user-id'] ?? req.headers['x-creator-id']
  if (typeof header !== 'string' || !header) {
    res.status(401).json({ error: 'Missing user identity' })
    return null
  }
  return header
}

app.get('/workspaces', async (req: Request, res: Response) => {
  const creatorId = requireUserIdHeader(req, res)
  if (!creatorId) return
  return res.status(200).json(await getWorkspacesForUser(creatorId))
})

app.post('/workspaces', async (req: Request, res: Response) => {
  const creatorId = requireUserIdHeader(req, res)
  if (!creatorId) return

  const { name } = req.body as { name?: unknown }
  if (typeof name !== 'string' || !name.trim() || name.length > 80) {
    return res.status(422).json({ error: 'name must be a string up to 80 characters' })
  }

  const workspace = await createWorkspace(creatorId, name.trim())
  return res.status(201).json(workspace)
})

app.get('/workspaces/:id/members', async (req: Request, res: Response) => {
  const creatorId = requireUserIdHeader(req, res)
  if (!creatorId) return
  if (!(await isWorkspaceMember(req.params.id, creatorId))) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  return res.status(200).json(await getWorkspaceMembers(req.params.id))
})

// Internal endpoint used by the web app when switching the active workspace.
app.get('/workspaces/:id/membership', async (req: Request, res: Response) => {
  const creatorId = typeof req.query.creator_id === 'string' ? req.query.creator_id : ''
  if (!creatorId) return res.status(422).json({ error: 'creator_id is required' })

  const membership = await getWorkspaceMembership(req.params.id, creatorId)
  if (!membership) return res.status(404).json({ error: 'Not a workspace member' })
  return res.status(200).json(membership)
})

app.post('/workspaces/:id/invites', async (req: Request, res: Response) => {
  const creatorId = requireUserIdHeader(req, res)
  if (!creatorId) return
  const membership = await getWorkspaceMembership(req.params.id, creatorId)
  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const { email, role } = req.body as { email?: unknown; role?: unknown }
  if (typeof email !== 'string' || !email.includes('@') || email.length > 254) {
    return res.status(422).json({ error: 'email is required' })
  }
  const inviteRole =
    typeof role === 'string' && ['admin', 'editor', 'viewer'].includes(role) ? role : 'editor'

  const invite = await createWorkspaceInvite({
    workspaceId: req.params.id,
    email: email.trim(),
    role: inviteRole,
    token: randomBytes(24).toString('hex'),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  })
  return res.status(201).json(invite)
})

app.get('/workspaces/invites/:token', async (req: Request, res: Response) => {
  const invite = await getWorkspaceInviteByToken(req.params.token)
  if (!invite) return res.status(404).json({ error: 'Invite not found' })
  return res.status(200).json({
    workspace_id: invite.workspace_id,
    workspace_name: invite.workspace_name,
    email: invite.email,
    role: invite.role,
    status: invite.status,
    expires_at: invite.expires_at,
  })
})

app.post('/workspaces/invites/:token/accept', async (req: Request, res: Response) => {
  const creatorId = requireUserIdHeader(req, res)
  if (!creatorId) return

  const workspaceId = await acceptWorkspaceInvite(req.params.token, creatorId)
  if (!workspaceId) return res.status(404).json({ error: 'Invite not found or expired' })
  return res.status(200).json({ workspace_id: workspaceId })
})

// ─── Client approvals ─────────────────────────────────────────────────────

app.post('/approvals', async (req: Request, res: Response) => {
  const creatorId = requireCreatorHeader(req, res)
  if (!creatorId) return

  const { workspace_id, resource_type, resource_id, title, caption, platform, scheduled_at } =
    req.body as {
      workspace_id?: unknown
      resource_type?: unknown
      resource_id?: unknown
      title?: unknown
      caption?: unknown
      platform?: unknown
      scheduled_at?: unknown
    }

  if (typeof resource_type !== 'string' || typeof resource_id !== 'string') {
    return res.status(422).json({ error: 'resource_type and resource_id are required' })
  }
  if (typeof title !== 'string' || !title.trim() || title.length > 200) {
    return res.status(422).json({ error: 'title must be a string up to 200 characters' })
  }

  const workspaceId = typeof workspace_id === 'string' ? workspace_id : null
  if (workspaceId && !(await isWorkspaceMember(workspaceId, creatorId))) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const scheduledAt =
    typeof scheduled_at === 'string' && scheduled_at ? new Date(scheduled_at) : null
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
    return res.status(422).json({ error: 'scheduled_at must be a valid date' })
  }

  const approval = await createApprovalRequest({
    creatorId,
    workspaceId,
    resourceType: resource_type,
    resourceId: resource_id,
    title: title.trim(),
    caption: typeof caption === 'string' ? caption.slice(0, 5000) : null,
    platform: typeof platform === 'string' ? platform : null,
    scheduledAt,
    token: randomBytes(24).toString('hex'),
  })
  return res.status(201).json(approval)
})

app.get('/approvals', async (req: Request, res: Response) => {
  const creatorId = requireCreatorHeader(req, res)
  if (!creatorId) return
  return res.status(200).json(await getApprovalsByCreator(creatorId))
})

app.post('/approvals/:id/withdraw', async (req: Request, res: Response) => {
  const creatorId = requireCreatorHeader(req, res)
  if (!creatorId) return
  const updated = await withdrawApproval(req.params.id, creatorId)
  if (!updated) {
    return res.status(404).json({ error: 'Approval not found or already resolved' })
  }
  return res.status(200).json(updated)
})

app.get('/approvals/:token', async (req: Request, res: Response) => {
  const approval = await getApprovalByToken(req.params.token)
  if (!approval || approval.status === 'withdrawn') {
    return res.status(404).json({ error: 'Approval not found' })
  }

  return res.status(200).json({
    title: approval.title,
    caption: approval.caption,
    platform: approval.platform,
    scheduled_at: approval.scheduled_at,
    status: approval.status,
    feedback: approval.feedback,
    created_at: approval.created_at,
    responded_at: approval.responded_at,
  })
})

app.post('/approvals/:token/respond', async (req: Request, res: Response) => {
  const { status, feedback } = req.body as { status?: unknown; feedback?: unknown }

  if (status !== 'approved' && status !== 'changes_requested') {
    return res.status(422).json({ error: 'status must be approved or changes_requested' })
  }

  const updated = await respondToApproval(
    req.params.token,
    status as 'approved' | 'changes_requested',
    typeof feedback === 'string' ? feedback.slice(0, 1000) : null,
  )
  if (!updated) {
    return res.status(404).json({ error: 'Approval not found or already answered' })
  }

  try {
    await publishEvent({
      eventId: randomBytes(16).toString('hex'),
      occurredAt: new Date().toISOString(),
      type: 'approval.responded',
      payload: {
        approvalId: updated.id,
        creatorId: updated.creator_id,
        postId: updated.resource_type === 'post' ? updated.resource_id : null,
        title: updated.title,
        status: updated.status as 'approved' | 'changes_requested',
        feedback: updated.feedback,
      },
    })
  } catch (err) {
    // The client's response is already recorded; notification delivery is best-effort.
    logger.error(
      { err: err instanceof Error ? err : new Error(String(err)) },
      'failed to publish approval.responded event',
    )
  }

  return res.status(200).json({
    status: updated.status,
    feedback: updated.feedback,
    responded_at: updated.responded_at,
  })
})

app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pingDatabase()
    await pingRedis()
    res.json({ status: 'ready', service: 'auth-service' })
  } catch (err) {
    logger.error({ err }, 'readiness check failed')
    res.status(503).json({ status: 'not_ready', service: 'auth-service' })
  }
})

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'auth-service', uptime: process.uptime() })
})

// ─── Start server ──────────────────────────────────────────────────────────
let httpServer: import('http').Server | undefined

const PORT = process.env.PORT ?? 3004

if (process.env.NODE_ENV !== 'test') {
  httpServer = app.listen(PORT, () => {
    logger.info(`[auth-service] listening on port ${PORT}`)
  })
  startTokenRefreshJob()
}

export { app }

// ─── Graceful shutdown ─────────────────────────────────────────────────────
// Cloud Run sends SIGTERM before killing the instance. Stop accepting
// requests, release the DB pool, then exit (forced after 10s).
if (process.env.NODE_ENV !== 'test') {
  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`[${signal}] received, shutting down`)
    const forceExit = setTimeout(() => process.exit(1), 10_000)
    forceExit.unref()

    try {
      await disconnect()
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err : new Error(String(err)) },
        '[shutdown] failed to drain message bus',
      )
    }
    await closeHealthRedis().catch(() => undefined)

    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()))
    }
    try {
      await closePool()
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err : new Error(String(err)) },
        '[shutdown] failed to close resources',
      )
    }
    process.exit(0)
  }

  process.once('SIGTERM', () => void shutdown('SIGTERM'))
  process.once('SIGINT', () => void shutdown('SIGINT'))
}

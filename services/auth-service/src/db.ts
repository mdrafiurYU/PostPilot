// PostgreSQL data access for channels, posts, and users

import { createPgPool } from '@postpilot/db'
import bcrypt from 'bcryptjs'
import type { Channel, Post, Platform } from '@postpilot/types'

const pool = createPgPool()

function rowToChannel(row: Record<string, unknown>): Channel {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    platform: row.platform as Platform,
    platform_user_id: row.platform_user_id as string,
    platform_username: row.platform_username as string,
    token_vault_key: row.token_vault_key as string,
    token_expires_at: row.token_expires_at as Date,
    status: row.status as Channel['status'],
    post_count: Number(row.post_count),
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

function rowToPost(row: Record<string, unknown>): Post {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    channel_id: row.channel_id as string,
    asset_id: row.asset_id as string | undefined,
    clip_id: row.clip_id as string | undefined,
    caption_id: row.caption_id as string | undefined,
    batch_id: row.batch_id as string | undefined,
    scheduled_at: row.scheduled_at as Date,
    published_at: row.published_at as Date | undefined,
    platform_post_id: row.platform_post_id as string | undefined,
    status: row.status as Post['status'],
    retry_count: Number(row.retry_count),
    last_error: row.last_error as string | undefined,
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

function rowToUser(row: Record<string, unknown>): User {
  return {
    id: row.id as string,
    email: row.email as string,
    password_hash: row.password_hash as string,
    name: row.name as string | null,
    avatar_url: (row.avatar_url as string | null) ?? null,
    email_verified: row.email_verified as boolean,
    email_verified_at: (row.email_verified_at as Date | null) ?? null,
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

// ─── users ────────────────────────────────────────────────────────────────────

export interface User {
  id: string
  email: string
  password_hash: string
  name: string | null
  avatar_url: string | null
  email_verified: boolean
  email_verified_at: Date | null
  created_at: Date
  updated_at: Date
}

export async function insertUser(user: User): Promise<User> {
  const result = await pool.query(
    `INSERT INTO users (id, email, password_hash, name, avatar_url, email_verified, email_verified_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      user.id,
      user.email,
      user.password_hash,
      user.name,
      user.avatar_url,
      user.email_verified,
      user.email_verified_at,
      user.created_at,
      user.updated_at,
    ],
  )
  return rowToUser(result.rows[0])
}

export async function createUserWithEmail(
  email: string,
  password: string,
  name?: string | null,
): Promise<User> {
  const passwordHash = await bcrypt.hash(password, 10) // 10 rounds
  const id = crypto.randomUUID()
  const now = new Date()
  return insertUser({
    id,
    email,
    password_hash: passwordHash,
    name: name ?? null,
    avatar_url: null,
    email_verified: false,
    email_verified_at: null,
    created_at: now,
    updated_at: now,
  })
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const result = await pool.query('SELECT * FROM users WHERE email = $1', [email])
  if (result.rows.length === 0) return null
  return rowToUser(result.rows[0])
}

export async function getUserById(id: string): Promise<User | null> {
  const result = await pool.query('SELECT * FROM users WHERE id = $1', [id])
  if (result.rows.length === 0) return null
  return rowToUser(result.rows[0])
}

export async function updateUserProfile(
  id: string,
  name: string | null,
  avatarUrl: string | null,
): Promise<User | null> {
  const result = await pool.query(
    'UPDATE users SET name = $1, avatar_url = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
    [name, avatarUrl, id],
  )
  if (result.rows.length === 0) return null
  return rowToUser(result.rows[0])
}

/** Change the account email; the caller must reset verification. */
export async function updateUserEmail(id: string, email: string): Promise<User | null> {
  const result = await pool.query(
    `UPDATE users
     SET email = $1, email_verified = false, email_verified_at = NULL, updated_at = NOW()
     WHERE id = $2 RETURNING *`,
    [email, id],
  )
  if (result.rows.length === 0) return null
  return rowToUser(result.rows[0])
}

/** Permanently delete an account (related rows cascade). */
export async function deleteUser(id: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM users WHERE id = $1', [id])
  return (result.rowCount ?? 0) > 0
}

export async function updateUserPassword(id: string, passwordHash: string): Promise<void> {
  await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
    passwordHash,
    id,
  ])
}

export async function markEmailVerified(id: string): Promise<void> {
  await pool.query(
    'UPDATE users SET email_verified = true, email_verified_at = NOW(), updated_at = NOW() WHERE id = $1',
    [id],
  )
}

// ─── account tokens (email verification / password reset) ───────────────────
// Tokens are stored as SHA-256 hashes and consumed atomically.

export async function insertEmailVerificationToken(
  userId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await pool.query(
    `INSERT INTO email_verification_tokens (token_hash, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, userId, expiresAt],
  )
}

export async function consumeEmailVerificationToken(tokenHash: string): Promise<string | null> {
  const result = await pool.query(
    `UPDATE email_verification_tokens SET used_at = NOW()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
     RETURNING user_id`,
    [tokenHash],
  )
  return (result.rows[0]?.user_id as string | undefined) ?? null
}

export async function deleteEmailVerificationTokens(userId: string): Promise<void> {
  await pool.query('DELETE FROM email_verification_tokens WHERE user_id = $1', [userId])
}

export async function insertPasswordResetToken(
  userId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await pool.query(
    `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, userId, expiresAt],
  )
}

export async function consumePasswordResetToken(tokenHash: string): Promise<string | null> {
  const result = await pool.query(
    `UPDATE password_reset_tokens SET used_at = NOW()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
     RETURNING user_id`,
    [tokenHash],
  )
  return (result.rows[0]?.user_id as string | undefined) ?? null
}

export async function deletePasswordResetTokens(userId: string): Promise<void> {
  await pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId])
}

// ─── channels ─────────────────────────────────────────────────────────────────

export async function insertChannel(channel: Channel): Promise<Channel> {
  const result = await pool.query(
    `INSERT INTO channels
      (id, creator_id, platform, platform_user_id, platform_username,
       token_vault_key, token_expires_at, status, post_count, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [
      channel.id,
      channel.creator_id,
      channel.platform,
      channel.platform_user_id,
      channel.platform_username,
      channel.token_vault_key,
      channel.token_expires_at,
      channel.status,
      channel.post_count,
      channel.created_at,
      channel.updated_at,
    ],
  )
  return rowToChannel(result.rows[0])
}

export async function getChannelById(id: string): Promise<Channel | null> {
  const result = await pool.query('SELECT * FROM channels WHERE id = $1', [id])
  if (result.rows.length === 0) return null
  return rowToChannel(result.rows[0])
}

export async function getChannelsByCreatorAndPlatform(
  creatorId: string,
  platform: Platform,
): Promise<Channel[]> {
  const result = await pool.query(
    "SELECT * FROM channels WHERE creator_id = $1 AND platform = $2 AND status != 'disconnected'",
    [creatorId, platform],
  )
  return result.rows.map(rowToChannel)
}

export async function getChannelsByCreator(creatorId: string): Promise<Channel[]> {
  const result = await pool.query(
    "SELECT * FROM channels WHERE creator_id = $1 AND status != 'disconnected' ORDER BY created_at ASC",
    [creatorId],
  )
  return result.rows.map(rowToChannel)
}

export async function updateChannelStatus(id: string, status: Channel['status']): Promise<void> {
  await pool.query('UPDATE channels SET status = $1, updated_at = NOW() WHERE id = $2', [
    status,
    id,
  ])
}

export async function updateChannelTokenExpiry(id: string, tokenExpiresAt: Date): Promise<void> {
  await pool.query('UPDATE channels SET token_expires_at = $1, updated_at = NOW() WHERE id = $2', [
    tokenExpiresAt,
    id,
  ])
}

export async function getChannelsExpiringBefore(cutoff: Date): Promise<Channel[]> {
  const result = await pool.query(
    "SELECT * FROM channels WHERE token_expires_at < $1 AND status = 'active'",
    [cutoff],
  )
  return result.rows.map(rowToChannel)
}

export async function getDraftAndScheduledPostsByChannel(channelId: string): Promise<Post[]> {
  const result = await pool.query(
    "SELECT * FROM posts WHERE channel_id = $1 AND status IN ('draft', 'scheduled')",
    [channelId],
  )
  return result.rows.map(rowToPost)
}

export async function cancelPostsByChannel(channelId: string): Promise<void> {
  await pool.query(
    "UPDATE posts SET status = 'cancelled', updated_at = NOW() WHERE channel_id = $1 AND status IN ('draft', 'scheduled')",
    [channelId],
  )
}

// Alias: suspendPostsByChannel sets draft/scheduled posts to 'cancelled'
export async function suspendPostsByChannel(channelId: string): Promise<void> {
  await cancelPostsByChannel(channelId)
}

// ─── channel_tokens (durable dev storage shared with publishing/analytics) ───

export interface StoredTokens {
  access_token: string
  refresh_token: string
  expires_at: number
}

export async function getChannelTokens(vaultKey: string): Promise<StoredTokens | null> {
  const result = await pool.query('SELECT tokens FROM channel_tokens WHERE vault_key = $1', [
    vaultKey,
  ])
  return (result.rows[0]?.tokens as StoredTokens | undefined) ?? null
}

export async function upsertChannelTokens(
  vaultKey: string,
  tokens: StoredTokens,
): Promise<void> {
  await pool.query(
    `INSERT INTO channel_tokens (vault_key, tokens, created_at, updated_at)
     VALUES ($1, $2, NOW(), NOW())
     ON CONFLICT (vault_key) DO UPDATE SET
       tokens = EXCLUDED.tokens,
       updated_at = NOW()`,
    [vaultKey, JSON.stringify(tokens)],
  )
}

export async function deleteChannelTokens(vaultKey: string): Promise<void> {
  await pool.query('DELETE FROM channel_tokens WHERE vault_key = $1', [vaultKey])
}

// ─── Brand voice ───────────────────────────────────────────────────────────

export interface BrandVoice {
  id: string
  creator_id: string
  tone: string
  description: string | null
  banned_words: string[]
  emoji_policy: 'never' | 'sparingly' | 'freely'
  example_captions: string[]
  updated_at: Date
}

function rowToBrandVoice(row: Record<string, unknown>): BrandVoice {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    tone: row.tone as string,
    description: (row.description as string | null) ?? null,
    banned_words: (row.banned_words as string[]) ?? [],
    emoji_policy: row.emoji_policy as BrandVoice['emoji_policy'],
    example_captions: (row.example_captions as string[]) ?? [],
    updated_at: row.updated_at as Date,
  }
}

export async function getBrandVoice(creatorId: string): Promise<BrandVoice | null> {
  const result = await pool.query('SELECT * FROM brand_voices WHERE creator_id = $1', [creatorId])
  return result.rows[0] ? rowToBrandVoice(result.rows[0]) : null
}

export async function upsertBrandVoice(
  creatorId: string,
  input: {
    tone: string
    description?: string | null
    banned_words: string[]
    emoji_policy: BrandVoice['emoji_policy']
    example_captions: string[]
  },
): Promise<BrandVoice> {
  const result = await pool.query(
    `INSERT INTO brand_voices
       (creator_id, tone, description, banned_words, emoji_policy, example_captions, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6, now())
     ON CONFLICT (creator_id) DO UPDATE SET
       tone = EXCLUDED.tone,
       description = EXCLUDED.description,
       banned_words = EXCLUDED.banned_words,
       emoji_policy = EXCLUDED.emoji_policy,
       example_captions = EXCLUDED.example_captions,
       updated_at = now()
     RETURNING *`,
    [
      creatorId,
      input.tone,
      input.description ?? null,
      input.banned_words,
      input.emoji_policy,
      input.example_captions,
    ],
  )
  return rowToBrandVoice(result.rows[0])
}

// ─── Workspaces ────────────────────────────────────────────────────────────

export interface Workspace {
  id: string
  name: string
  owner_id: string
  role: string
  member_count: number
  created_at: Date
}

export interface WorkspaceMember {
  user_id: string
  email: string
  name: string | null
  role: string
  created_at: Date
}

export interface WorkspaceInvite {
  id: string
  workspace_id: string
  email: string
  role: string
  token: string
  status: string
  created_at: Date
  expires_at: Date
}

export async function createWorkspace(ownerId: string, name: string): Promise<Workspace> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query(
      'INSERT INTO workspaces (name, owner_id) VALUES ($1, $2) RETURNING *',
      [name, ownerId],
    )
    await client.query(
      'INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)',
      [result.rows[0].id, ownerId, 'owner'],
    )
    await client.query('COMMIT')
    return {
      id: result.rows[0].id as string,
      name: result.rows[0].name as string,
      owner_id: result.rows[0].owner_id as string,
      role: 'owner',
      member_count: 1,
      created_at: result.rows[0].created_at as Date,
    }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function getWorkspacesForUser(userId: string): Promise<Workspace[]> {
  const result = await pool.query(
    `SELECT w.*, wm.role,
       (SELECT count(*) FROM workspace_members m WHERE m.workspace_id = w.id) AS member_count
     FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE wm.user_id = $1
     ORDER BY w.created_at DESC`,
    [userId],
  )
  return result.rows.map((row) => ({
    id: row.id as string,
    name: row.name as string,
    owner_id: row.owner_id as string,
    role: row.role as string,
    member_count: Number(row.member_count),
    created_at: row.created_at as Date,
  }))
}

export async function getWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  const result = await pool.query(
    `SELECT wm.user_id, wm.role, wm.created_at, u.email, u.name
     FROM workspace_members wm
     JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = $1
     ORDER BY wm.created_at ASC`,
    [workspaceId],
  )
  return result.rows.map((row) => ({
    user_id: row.user_id as string,
    email: row.email as string,
    name: (row.name as string | null) ?? null,
    role: row.role as string,
    created_at: row.created_at as Date,
  }))
}

export async function isWorkspaceMember(
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const result = await pool.query(
    'SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, userId],
  )
  return result.rows.length > 0
}

export interface WorkspaceMembership {
  workspace_id: string
  name: string
  owner_id: string
  role: string
}

export async function getWorkspaceMembership(
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMembership | null> {
  const result = await pool.query(
    `SELECT w.id AS workspace_id, w.name, w.owner_id, wm.role
     FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE w.id = $1 AND wm.user_id = $2`,
    [workspaceId, userId],
  )
  const row = result.rows[0]
  if (!row) return null

  return {
    workspace_id: row.workspace_id as string,
    name: row.name as string,
    owner_id: row.owner_id as string,
    role: row.role as string,
  }
}

export async function createWorkspaceInvite(input: {
  workspaceId: string
  email: string
  role: string
  token: string
  expiresAt: Date
}): Promise<WorkspaceInvite> {
  const result = await pool.query(
    `INSERT INTO workspace_invites (workspace_id, email, role, token, expires_at)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING *`,
    [input.workspaceId, input.email, input.role, input.token, input.expiresAt],
  )
  return result.rows[0] as WorkspaceInvite
}

export async function getWorkspaceInviteByToken(
  token: string,
): Promise<(WorkspaceInvite & { workspace_name: string }) | null> {
  const result = await pool.query(
    `SELECT i.*, w.name AS workspace_name
     FROM workspace_invites i
     JOIN workspaces w ON w.id = i.workspace_id
     WHERE i.token = $1`,
    [token],
  )
  if (result.rows.length === 0) return null
  return result.rows[0] as WorkspaceInvite & { workspace_name: string }
}

export async function acceptWorkspaceInvite(
  token: string,
  userId: string,
): Promise<string | null> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const invite = await client.query(
      `SELECT * FROM workspace_invites
       WHERE token = $1 AND status = 'pending' AND expires_at > now()
       FOR UPDATE`,
      [token],
    )
    if (invite.rows.length === 0) {
      await client.query('ROLLBACK')
      return null
    }

    await client.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [invite.rows[0].workspace_id, userId, invite.rows[0].role],
    )
    await client.query("UPDATE workspace_invites SET status = 'accepted' WHERE id = $1", [
      invite.rows[0].id,
    ])
    await client.query('COMMIT')
    return invite.rows[0].workspace_id as string
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

// ─── Client approvals ──────────────────────────────────────────────────────

export interface ApprovalRequest {
  id: string
  creator_id: string
  workspace_id: string | null
  resource_type: string
  resource_id: string
  title: string
  caption: string | null
  platform: string | null
  scheduled_at: Date | null
  status: string
  token: string
  feedback: string | null
  created_at: Date
  responded_at: Date | null
}

function rowToApproval(row: Record<string, unknown>): ApprovalRequest {
  return {
    id: row.id as string,
    creator_id: row.creator_id as string,
    workspace_id: (row.workspace_id as string | null) ?? null,
    resource_type: row.resource_type as string,
    resource_id: row.resource_id as string,
    title: row.title as string,
    caption: (row.caption as string | null) ?? null,
    platform: (row.platform as string | null) ?? null,
    scheduled_at: (row.scheduled_at as Date | null) ?? null,
    status: row.status as string,
    token: row.token as string,
    feedback: (row.feedback as string | null) ?? null,
    created_at: row.created_at as Date,
    responded_at: (row.responded_at as Date | null) ?? null,
  }
}

export async function createApprovalRequest(input: {
  creatorId: string
  workspaceId?: string | null
  resourceType: string
  resourceId: string
  title: string
  caption?: string | null
  platform?: string | null
  scheduledAt?: Date | null
  token: string
}): Promise<ApprovalRequest> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // A fresh request supersedes any still-open request for the same resource,
    // so an older link cannot keep the post gated or be answered out of order.
    await client.query(
      `UPDATE approval_requests
       SET status = 'withdrawn', responded_at = now()
       WHERE creator_id = $1
         AND resource_type = $2
         AND resource_id = $3
         AND status IN ('pending', 'changes_requested')`,
      [input.creatorId, input.resourceType, input.resourceId],
    )
    const result = await client.query(
      `INSERT INTO approval_requests
         (creator_id, workspace_id, resource_type, resource_id, title, caption, platform, scheduled_at, token)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        input.creatorId,
        input.workspaceId ?? null,
        input.resourceType,
        input.resourceId,
        input.title,
        input.caption ?? null,
        input.platform ?? null,
        input.scheduledAt ?? null,
        input.token,
      ],
    )
    await client.query('COMMIT')
    return rowToApproval(result.rows[0])
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function getApprovalByToken(token: string): Promise<ApprovalRequest | null> {
  const result = await pool.query('SELECT * FROM approval_requests WHERE token = $1', [token])
  return result.rows[0] ? rowToApproval(result.rows[0]) : null
}

export async function respondToApproval(
  token: string,
  status: 'approved' | 'changes_requested',
  feedback?: string | null,
): Promise<ApprovalRequest | null> {
  const result = await pool.query(
    `UPDATE approval_requests
     SET status = $2, feedback = $3, responded_at = now()
     WHERE token = $1 AND status = 'pending'
     RETURNING *`,
    [token, status, feedback ?? null],
  )
  return result.rows[0] ? rowToApproval(result.rows[0]) : null
}

export async function getApprovalsByCreator(creatorId: string): Promise<ApprovalRequest[]> {
  const result = await pool.query(
    'SELECT * FROM approval_requests WHERE creator_id = $1 ORDER BY created_at DESC',
    [creatorId],
  )
  return result.rows.map(rowToApproval)
}

/** Withdraw an unanswered approval request so the post can publish again. */
export async function withdrawApproval(
  id: string,
  creatorId: string,
): Promise<ApprovalRequest | null> {
  const result = await pool.query(
    `UPDATE approval_requests
     SET status = 'withdrawn', responded_at = now()
     WHERE id = $1 AND creator_id = $2 AND status IN ('pending', 'changes_requested')
     RETURNING *`,
    [id, creatorId],
  )
  return result.rows[0] ? rowToApproval(result.rows[0]) : null
}

// ─── Health / shutdown helpers ──────────────────────────────────────────────

/** Readiness probe: verifies the database connection works. */
export async function pingDatabase(): Promise<void> {
  await pool.query('SELECT 1')
}

/** Close the pool during graceful shutdown. */
export async function closePool(): Promise<void> {
  await pool.end()
}

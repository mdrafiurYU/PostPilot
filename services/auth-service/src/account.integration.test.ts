// Account management integration tests — profile, password change,
// email verification and password reset.
//
// Run against the real Express app with the DB, vault, message bus and mailer
// replaced by in-memory implementations.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import bcrypt from 'bcryptjs'

// ─── In-memory stores ────────────────────────────────────────────────────────

interface StoredUser {
  id: string
  email: string
  password_hash: string
  name: string | null
  email_verified: boolean
  email_verified_at: Date | null
  created_at: Date
  updated_at: Date
}

interface StoredToken {
  userId: string
  expiresAt: Date
  usedAt: Date | null
}

const userStore = new Map<string, StoredUser>()
const verificationStore = new Map<string, StoredToken>()
const resetStore = new Map<string, StoredToken>()
const sentMails: Array<{ to: string; subject: string; text: string }> = []

// ─── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('./db.js', () => ({
  insertChannel: vi.fn(),
  getChannelById: vi.fn(async () => null),
  getChannelsByCreator: vi.fn(async () => []),
  getChannelsByCreatorAndPlatform: vi.fn(async () => []),
  updateChannelStatus: vi.fn(async () => undefined),
  updateChannelTokenExpiry: vi.fn(async () => undefined),
  getChannelsExpiringBefore: vi.fn(async () => []),
  getDraftAndScheduledPostsByChannel: vi.fn(async () => []),
  cancelPostsByChannel: vi.fn(async () => undefined),
  suspendPostsByChannel: vi.fn(async () => undefined),

  createUserWithEmail: vi.fn(async (email: string, password: string, name?: string) => {
    const now = new Date()
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email,
      password_hash: await bcrypt.hash(password, 10),
      name: name ?? null,
      email_verified: false,
      email_verified_at: null,
      created_at: now,
      updated_at: now,
    }
    userStore.set(user.id, user)
    return user
  }),
  getUserByEmail: vi.fn(
    async (email: string) => [...userStore.values()].find((u) => u.email === email) ?? null,
  ),
  getUserById: vi.fn(async (id: string) => userStore.get(id) ?? null),
  updateUserProfile: vi.fn(async (id: string, name: string | null) => {
    const user = userStore.get(id)
    if (!user) return null
    const updated = { ...user, name, updated_at: new Date() }
    userStore.set(id, updated)
    return updated
  }),
  updateUserPassword: vi.fn(async (id: string, passwordHash: string) => {
    const user = userStore.get(id)
    if (user) userStore.set(id, { ...user, password_hash: passwordHash, updated_at: new Date() })
  }),
  markEmailVerified: vi.fn(async (id: string) => {
    const user = userStore.get(id)
    if (user) {
      userStore.set(id, { ...user, email_verified: true, email_verified_at: new Date() })
    }
  }),

  insertEmailVerificationToken: vi.fn(
    async (userId: string, tokenHash: string, expiresAt: Date) => {
      verificationStore.set(tokenHash, { userId, expiresAt, usedAt: null })
    },
  ),
  consumeEmailVerificationToken: vi.fn(async (tokenHash: string) => {
    const token = verificationStore.get(tokenHash)
    if (!token || token.usedAt || token.expiresAt <= new Date()) return null
    token.usedAt = new Date()
    return token.userId
  }),
  deleteEmailVerificationTokens: vi.fn(async (userId: string) => {
    for (const [key, value] of verificationStore) {
      if (value.userId === userId) verificationStore.delete(key)
    }
  }),

  insertPasswordResetToken: vi.fn(async (userId: string, tokenHash: string, expiresAt: Date) => {
    resetStore.set(tokenHash, { userId, expiresAt, usedAt: null })
  }),
  consumePasswordResetToken: vi.fn(async (tokenHash: string) => {
    const token = resetStore.get(tokenHash)
    if (!token || token.usedAt || token.expiresAt <= new Date()) return null
    token.usedAt = new Date()
    return token.userId
  }),
  deletePasswordResetTokens: vi.fn(async (userId: string) => {
    for (const [key, value] of resetStore) {
      if (value.userId === userId) resetStore.delete(key)
    }
  }),
}))

vi.mock('./vault.js', () => ({
  storeTokens: vi.fn(async () => undefined),
  getTokens: vi.fn(async () => ({
    access_token: 'stub_access',
    refresh_token: 'stub_refresh',
    expires_at: Date.now() + 3_600_000,
  })),
  deleteTokens: vi.fn(async () => undefined),
}))

vi.mock('./messageBus.js', () => ({
  publishEvent: vi.fn(async () => undefined),
  disconnect: vi.fn(async () => undefined),
}))

vi.mock('./mailer.js', () => ({
  sendVerificationEmail: vi.fn(async (to: string, token: string) => {
    sentMails.push({ to, subject: 'verify', text: token })
  }),
  sendPasswordResetEmail: vi.fn(async (to: string, token: string) => {
    sentMails.push({ to, subject: 'reset', text: token })
  }),
}))

import { app } from './index.js'
import { hashToken } from './tokens.js'

// ─── Helpers ────────────────────────────────────────────────────────────────

async function signup(email = 'alice@example.com', password = 'secret123', name = 'Alice') {
  return request(app).post('/auth/signup').send({ email, password, name })
}

function onlyUser(): StoredUser {
  return [...userStore.values()][0]
}

function lastMail(kind: 'verify' | 'reset'): { to: string; text: string } {
  const mail = [...sentMails].reverse().find((m) => m.subject === kind)
  if (!mail) throw new Error(`no ${kind} mail sent`)
  return mail
}

async function login(email: string, password: string) {
  return request(app).post('/auth/login').send({ email, password })
}

// ─── Tests ──────────────────────────────────────────────────────────────────

beforeEach(() => {
  userStore.clear()
  verificationStore.clear()
  resetStore.clear()
  sentMails.length = 0
  vi.clearAllMocks()
})

describe('signup + email verification', () => {
  it('creates an unverified user and sends a verification email', async () => {
    const res = await signup()

    expect(res.status).toBe(201)
    expect(res.body.user.email_verified).toBe(false)
    expect(res.body.user.password_hash).toBeUndefined()
    expect(lastMail('verify').to).toBe('alice@example.com')
  })

  it('verifies the email with the emailed token, and the token is single-use', async () => {
    await signup()
    const token = lastMail('verify').text

    const res = await request(app).post('/auth/verify-email').send({ token })
    expect(res.status).toBe(200)
    expect(res.body.verified).toBe(true)
    expect(onlyUser().email_verified).toBe(true)

    const second = await request(app).post('/auth/verify-email').send({ token })
    expect(second.status).toBe(400)
  })

  it('rejects an invalid verification token', async () => {
    const res = await request(app).post('/auth/verify-email').send({ token: 'nope' })
    expect(res.status).toBe(400)
  })

  it('resends verification for an unverified account', async () => {
    await signup()
    sentMails.length = 0

    const res = await request(app)
      .post('/auth/resend-verification')
      .send({ email: 'alice@example.com' })

    expect(res.status).toBe(200)
    expect(lastMail('verify')).toBeDefined()
  })

  it('returns the same generic response for unknown emails', async () => {
    const known = await request(app)
      .post('/auth/resend-verification')
      .send({ email: 'nobody@example.com' })

    expect(known.status).toBe(200)
    expect(known.body.message).toMatch(/if an unverified account exists/i)
    expect(sentMails).toHaveLength(0)
  })
})

describe('profile', () => {
  it('returns the profile without credentials', async () => {
    await signup()
    const user = onlyUser()

    const res = await request(app)
      .get(`/auth/users/${user.id}`)
      .set('x-creator-id', user.id)

    expect(res.status).toBe(200)
    expect(res.body.email).toBe('alice@example.com')
    expect(res.body.name).toBe('Alice')
    expect(res.body.password_hash).toBeUndefined()
  })

  it('updates the display name', async () => {
    await signup()
    const user = onlyUser()

    const res = await request(app)
      .patch(`/auth/users/${user.id}`)
      .set('x-creator-id', user.id)
      .send({ name: 'Alice Cooper' })

    expect(res.status).toBe(200)
    expect(res.body.name).toBe('Alice Cooper')
    expect(onlyUser().name).toBe('Alice Cooper')
  })

  it('returns 403 when the authenticated id does not match', async () => {
    await signup()
    const user = onlyUser()

    const res = await request(app)
      .patch(`/auth/users/${user.id}`)
      .set('x-creator-id', 'someone-else')
      .send({ name: 'Hacker' })

    expect(res.status).toBe(403)
    expect(onlyUser().name).toBe('Alice')
  })

  it('returns 404 for an unknown user', async () => {
    const res = await request(app).get('/auth/users/00000000-0000-0000-0000-000000000000')
    expect(res.status).toBe(404)
  })
})

describe('password change', () => {
  it('rejects an incorrect current password', async () => {
    await signup()
    const user = onlyUser()

    const res = await request(app).post(`/auth/users/${user.id}/password`).send({
      current_password: 'wrong-password',
      new_password: 'newsecret1',
    })

    expect(res.status).toBe(401)
  })

  it('changes the password and the new one works for login', async () => {
    await signup('alice@example.com', 'secret123')
    const user = onlyUser()

    const res = await request(app).post(`/auth/users/${user.id}/password`).send({
      current_password: 'secret123',
      new_password: 'newsecret1',
    })
    expect(res.status).toBe(204)

    expect((await login('alice@example.com', 'secret123')).status).toBe(401)
    expect((await login('alice@example.com', 'newsecret1')).status).toBe(200)
  })

  it('rejects a too-short new password', async () => {
    await signup()
    const user = onlyUser()

    const res = await request(app).post(`/auth/users/${user.id}/password`).send({
      current_password: 'secret123',
      new_password: '123',
    })
    expect(res.status).toBe(400)
  })
})

describe('password reset', () => {
  it('sends a reset email for a known account (generic response)', async () => {
    await signup()
    sentMails.length = 0

    const res = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'alice@example.com' })

    expect(res.status).toBe(200)
    expect(lastMail('reset').to).toBe('alice@example.com')
  })

  it('does not reveal whether an email exists', async () => {
    const known = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'nobody@example.com' })

    expect(known.status).toBe(200)
    expect(known.body.message).toMatch(/if an account exists/i)
    expect(sentMails).toHaveLength(0)
  })

  it('resets the password with a valid token, which is single-use', async () => {
    await signup('alice@example.com', 'secret123')
    await request(app).post('/auth/forgot-password').send({ email: 'alice@example.com' })
    const token = lastMail('reset').text

    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token, new_password: 'brandnew1' })
    expect(res.status).toBe(200)

    expect((await login('alice@example.com', 'secret123')).status).toBe(401)
    expect((await login('alice@example.com', 'brandnew1')).status).toBe(200)

    const reused = await request(app)
      .post('/auth/reset-password')
      .send({ token, new_password: 'another1' })
    expect(reused.status).toBe(400)
  })

  it('rejects an expired token', async () => {
    await signup()
    const user = onlyUser()
    const raw = 'expired-token'
    resetStore.set(hashToken(raw), {
      userId: user.id,
      expiresAt: new Date(Date.now() - 1000),
      usedAt: null,
    })

    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: raw, new_password: 'brandnew1' })
    expect(res.status).toBe(400)
  })

  it('rejects a too-short password', async () => {
    await signup()
    await request(app).post('/auth/forgot-password').send({ email: 'alice@example.com' })
    const token = lastMail('reset').text

    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token, new_password: '123' })
    expect(res.status).toBe(400)
  })
})

// Real-dependency integration test: runs against a migrated PostgreSQL
// instance when DATABASE_URL is set (CI migrations job), otherwise skipped.
//
//   DATABASE_URL=postgres://... pnpm --filter @postpilot/auth-service test
//
// Uses the real pg pool from db.ts (no mocks).

import { describe, it, expect, afterAll } from 'vitest'

const hasDb = Boolean(process.env.DATABASE_URL)

describe.skipIf(!hasDb)('auth-service db (real Postgres)', () => {
  afterAll(async () => {
    const { closePool } = await import('./db.js')
    await closePool()
  })

  it('creates a user, finds it by email, and deletes it', async () => {
    const { createUserWithEmail, getUserByEmail, getUserById, deleteUser } = await import(
      './db.js'
    )

    const email = `db-it-${Date.now()}@example.com`
    const created = await createUserWithEmail(email, 'secret123', 'DB Test')

    const byEmail = await getUserByEmail(email)
    expect(byEmail?.id).toBe(created.id)
    expect(byEmail?.email_verified).toBe(false)

    const byId = await getUserById(created.id)
    expect(byId?.name).toBe('DB Test')

    expect(await deleteUser(created.id)).toBe(true)
    expect(await getUserByEmail(email)).toBeNull()
  })

  it('updates the profile and marks the email verified', async () => {
    const { createUserWithEmail, updateUserProfile, markEmailVerified, getUserById, deleteUser } =
      await import('./db.js')

    const email = `db-it-profile-${Date.now()}@example.com`
    const user = await createUserWithEmail(email, 'secret123')

    const updated = await updateUserProfile(user.id, 'New Name', 'https://example.com/a.png')
    expect(updated?.name).toBe('New Name')
    expect(updated?.avatar_url).toBe('https://example.com/a.png')

    await markEmailVerified(user.id)
    const verified = await getUserById(user.id)
    expect(verified?.email_verified).toBe(true)
    expect(verified?.email_verified_at).toBeTruthy()

    await deleteUser(user.id)
  })

  it('creates, supersedes, responds to, and withdraws approval requests', async () => {
    const {
      createUserWithEmail,
      deleteUser,
      createApprovalRequest,
      getApprovalByToken,
      respondToApproval,
      withdrawApproval,
      getApprovalsByCreator,
    } = await import('./db.js')

    const user = await createUserWithEmail(`db-it-approval-${Date.now()}@example.com`, 'secret123')
    const resourceId = crypto.randomUUID()
    const base = {
      creatorId: user.id,
      resourceType: 'post',
      resourceId,
      title: 'Post approval',
      caption: 'Draft caption',
      platform: 'tiktok',
      scheduledAt: new Date(Date.now() + 3_600_000),
    }

    const first = await createApprovalRequest({ ...base, token: crypto.randomUUID() })
    expect(first.status).toBe('pending')
    expect(await getApprovalByToken(first.token)).toMatchObject({ caption: 'Draft caption' })

    // Re-requesting supersedes the older open request.
    const second = await createApprovalRequest({ ...base, token: crypto.randomUUID() })
    expect((await getApprovalByToken(first.token))?.status).toBe('withdrawn')

    const answered = await respondToApproval(second.token, 'changes_requested', 'Tighten the hook')
    expect(answered?.status).toBe('changes_requested')
    expect(answered?.feedback).toBe('Tighten the hook')

    // Answered requests cannot be answered again, but can still be withdrawn.
    expect(await respondToApproval(second.token, 'approved')).toBeNull()
    expect(await withdrawApproval(second.id, user.id)).toMatchObject({ status: 'withdrawn' })
    expect(await withdrawApproval(second.id, user.id)).toBeNull()

    expect(await getApprovalsByCreator(user.id)).toHaveLength(2)
    await deleteUser(user.id)
  })

  it('consumes email verification tokens exactly once', async () => {
    const {
      createUserWithEmail,
      insertEmailVerificationToken,
      consumeEmailVerificationToken,
      deleteUser,
    } = await import('./db.js')

    const user = await createUserWithEmail(`db-it-token-${Date.now()}@example.com`, 'secret123')
    const expiresAt = new Date(Date.now() + 60_000)

    await insertEmailVerificationToken(user.id, 'hash-1', expiresAt)
    expect(await consumeEmailVerificationToken('hash-1')).toBe(user.id)
    // Single-use: a second consume finds nothing.
    expect(await consumeEmailVerificationToken('hash-1')).toBeNull()

    await insertEmailVerificationToken(user.id, 'hash-expired', new Date(Date.now() - 1000))
    expect(await consumeEmailVerificationToken('hash-expired')).toBeNull()

    await deleteUser(user.id)
  })
})

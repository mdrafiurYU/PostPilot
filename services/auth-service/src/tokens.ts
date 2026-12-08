// Opaque token generation + hashing for email verification and password reset.
//
// The raw token is only ever sent to the user (email). The database stores a
// SHA-256 hash, so a DB leak does not expose usable tokens.

import { createHash, randomBytes } from 'crypto'

export function generateToken(): string {
  return randomBytes(32).toString('hex')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000 // 1 hour

export function webAppUrl(): string {
  return process.env.WEB_APP_URL ?? 'http://localhost:3001'
}

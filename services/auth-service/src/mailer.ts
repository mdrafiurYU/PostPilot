// Transactional email for account management (verification, password reset).
//
// Transport is intentionally a thin integration point: links are logged in
// development and a real provider (SendGrid/Resend/SES) should be wired in for
// production. The message-building logic lives here so both call sites share it.

import { createLogger } from '@postpilot/logger'
import { webAppUrl } from './tokens.js'

const logger = createLogger('auth-service')

export interface MailMessage {
  to: string
  subject: string
  text: string
}

export async function sendMail(message: MailMessage): Promise<void> {
  // TODO: integrate a transactional email provider (SendGrid/Resend/SES).
  logger.info(
    { to: message.to, subject: message.subject },
    '[mailer] email transport not configured — logging instead of sending',
  )
  logger.info(`[mailer] ${message.text}`)
}

export function verificationLink(token: string): string {
  return `${webAppUrl()}/verify-email?token=${encodeURIComponent(token)}`
}

export function passwordResetLink(token: string): string {
  return `${webAppUrl()}/reset-password?token=${encodeURIComponent(token)}`
}

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  await sendMail({
    to,
    subject: 'Verify your PostPilot email',
    text:
      `Welcome to PostPilot! Verify your email by opening this link:\n` +
      `${verificationLink(token)}\n\nThe link expires in 24 hours.`,
  })
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  await sendMail({
    to,
    subject: 'Reset your PostPilot password',
    text:
      `We received a request to reset your PostPilot password. Open this link to choose a new one:\n` +
      `${passwordResetLink(token)}\n\nIf you didn't request this, you can ignore this email. The link expires in 1 hour.`,
  })
}

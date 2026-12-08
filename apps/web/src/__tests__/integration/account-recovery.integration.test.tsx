/**
 * Integration tests: account recovery pages
 * forgot password → reset password (token from URL) → email verification
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) =>
    React.createElement('a', { href, ...props }, children),
}))

vi.mock('@/lib/api/users', () => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  verifyEmail: vi.fn(),
}))

import ForgotPasswordPage from '@/app/(auth)/forgot-password/page'
import ResetPasswordPage from '@/app/(auth)/reset-password/page'
import VerifyEmailPage from '@/app/(auth)/verify-email/page'
import { requestPasswordReset, resetPassword, verifyEmail } from '@/lib/api/users'

function wrap(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>)
}

const GENERIC = {
  message: 'If an account exists for that email, a password reset link has been sent.',
}

describe('Forgot password page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('submits the email and shows the generic confirmation', async () => {
    vi.mocked(requestPasswordReset).mockResolvedValue(GENERIC)
    wrap(<ForgotPasswordPage />)

    await userEvent.type(screen.getByLabelText('Email'), 'alice@example.com')
    await userEvent.click(screen.getByRole('button', { name: /send reset link/i }))

    await waitFor(() => {
      expect(requestPasswordReset).toHaveBeenCalledWith('alice@example.com')
    })
    expect(await screen.findByText(GENERIC.message)).toBeInTheDocument()
  })
})

describe('Reset password page', () => {
  const originalUrl = window.location.href

  beforeEach(() => {
    vi.clearAllMocks()
    window.history.pushState({}, '', '/reset-password?token=reset-token-123')
    vi.mocked(resetPassword).mockResolvedValue({ message: 'Password updated. You can now sign in.' })
  })

  afterEach(() => {
    window.history.pushState({}, '', originalUrl)
  })

  it('submits the token from the URL with the new password', async () => {
    wrap(<ResetPasswordPage />)

    await userEvent.type(await screen.findByLabelText('New password'), 'newsecret1')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'newsecret1')
    await userEvent.click(screen.getByRole('button', { name: /update password/i }))

    await waitFor(() => {
      expect(resetPassword).toHaveBeenCalledWith('reset-token-123', 'newsecret1')
    })
    expect(await screen.findByText(/password updated/i)).toBeInTheDocument()
  })

  it('does not submit when passwords do not match', async () => {
    wrap(<ResetPasswordPage />)

    await userEvent.type(await screen.findByLabelText('New password'), 'newsecret1')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'different1')
    await userEvent.click(screen.getByRole('button', { name: /update password/i }))

    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument()
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it('shows an error when the token is missing', async () => {
    window.history.pushState({}, '', '/reset-password')
    wrap(<ResetPasswordPage />)

    expect(await screen.findByText(/reset link is invalid/i)).toBeInTheDocument()
  })
})

describe('Verify email page', () => {
  const originalUrl = window.location.href

  beforeEach(() => {
    vi.clearAllMocks()
    window.history.pushState({}, '', '/verify-email?token=verify-token-123')
  })

  afterEach(() => {
    window.history.pushState({}, '', originalUrl)
  })

  it('verifies the token from the URL and shows success', async () => {
    vi.mocked(verifyEmail).mockResolvedValue({ verified: true })
    wrap(<VerifyEmailPage />)

    await waitFor(() => {
      expect(verifyEmail).toHaveBeenCalledWith('verify-token-123')
    })
    expect(await screen.findByText('Email verified')).toBeInTheDocument()
  })

  it('shows an error for an invalid token', async () => {
    vi.mocked(verifyEmail).mockRejectedValue(new Error('invalid'))
    wrap(<VerifyEmailPage />)

    expect(await screen.findByText('Verification failed')).toBeInTheDocument()
  })
})

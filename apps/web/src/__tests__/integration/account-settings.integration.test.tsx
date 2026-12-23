/**
 * Integration test: Settings / profile page
 * load profile → edit name → resend verification → change password
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import { ToastProvider } from '@/components/ui/toast'
import type { UserProfile } from '@/types'

vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({
    data: {
      accessToken: 'test-jwt-token',
      creatorId: 'creator-1',
      user: { id: 'creator-1', email: 'alice@example.com', name: 'Alice' },
      expires: new Date().toISOString(),
    },
    status: 'authenticated',
  })),
}))

vi.mock('@/lib/api/users', () => ({
  usersKeys: { profile: (id: string) => ['users', id] },
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
  changeEmail: vi.fn(),
  deleteAccount: vi.fn(),
  resendVerification: vi.fn(),
}))

vi.mock('@/lib/api/notifications', () => ({
  getPreferences: vi.fn(async (creatorId: string) => ({
    creator_id: creatorId,
    in_app: true,
    push: true,
    email: true,
    muted_types: [],
  })),
  updatePreferences: vi.fn(),
}))

vi.mock('@/lib/api/brandVoice', () => ({
  brandVoiceKeys: { detail: (id: string) => ['brand-voice', id] },
  getBrandVoice: vi.fn(async () => ({
    creator_id: 'creator-1',
    tone: 'professional',
    description: null,
    banned_words: [],
    emoji_policy: 'sparingly',
    example_captions: [],
    updated_at: null,
  })),
  updateBrandVoice: vi.fn(),
}))

vi.mock('@/lib/api/workspaces', () => ({
  workspacesKeys: { all: ['workspaces'] },
  getWorkspaces: vi.fn(async () => []),
  createWorkspace: vi.fn(),
  inviteToWorkspace: vi.fn(),
}))

import SettingsPage from '@/app/(app)/settings/page'
import { getProfile, updateProfile, changePassword, resendVerification } from '@/lib/api/users'

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'creator-1',
    email: 'alice@example.com',
    name: 'Alice',
    email_verified: true,
    email_verified_at: new Date(),
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <SettingsPage />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('Settings / profile page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getProfile).mockResolvedValue(makeProfile())
    vi.mocked(updateProfile).mockImplementation(async (_id, data) =>
      makeProfile({ name: data.name ?? null }),
    )
    vi.mocked(changePassword).mockResolvedValue(undefined)
    vi.mocked(resendVerification).mockResolvedValue({ message: 'Verification email sent.' })
  })

  it('loads and shows the profile', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByDisplayValue('Alice')).toBeInTheDocument()
    })
    expect(screen.getByText('alice@example.com')).toBeInTheDocument()
    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(getProfile).toHaveBeenCalledWith('creator-1')
  })

  it('saves an updated display name', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByDisplayValue('Alice')).toBeInTheDocument())

    const nameInput = screen.getByLabelText('Name')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Alice Cooper')
    await userEvent.click(screen.getByRole('button', { name: /save profile/i }))

    await waitFor(() => {
      expect(updateProfile).toHaveBeenCalledWith('creator-1', {
        name: 'Alice Cooper',
        avatar_url: null,
      })
    })
    expect(await screen.findByText('Profile saved')).toBeInTheDocument()
  })

  it('offers to resend verification for an unverified email', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile({ email_verified: false }))
    renderPage()

    const resend = await screen.findByRole('button', { name: /resend verification email/i })
    expect(screen.getByText('Not verified')).toBeInTheDocument()

    await userEvent.click(resend)

    await waitFor(() => {
      expect(resendVerification).toHaveBeenCalledWith('alice@example.com')
    })
  })

  it('rejects mismatched new passwords without calling the API', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByDisplayValue('Alice')).toBeInTheDocument())

    await userEvent.type(screen.getByLabelText('Current password'), 'secret123')
    await userEvent.type(screen.getByLabelText('New password'), 'newsecret1')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'different1')
    await userEvent.click(screen.getByRole('button', { name: /change password/i }))

    expect(await screen.findByText('New passwords do not match.')).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('changes the password when the form is valid', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByDisplayValue('Alice')).toBeInTheDocument())

    await userEvent.type(screen.getByLabelText('Current password'), 'secret123')
    await userEvent.type(screen.getByLabelText('New password'), 'newsecret1')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'newsecret1')
    await userEvent.click(screen.getByRole('button', { name: /change password/i }))

    await waitFor(() => {
      expect(changePassword).toHaveBeenCalledWith('creator-1', {
        current_password: 'secret123',
        new_password: 'newsecret1',
      })
    })
    expect(await screen.findByText('Password changed')).toBeInTheDocument()
  })
})

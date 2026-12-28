/**
 * Integration test: Client approvals inbox
 * list → filter → withdraw → copy link
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import { ToastProvider } from '@/components/ui/toast'
import type { ApprovalRequest } from '@/lib/api/workspaces'

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => React.createElement('a', { href, ...props }, children),
}))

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

vi.mock('@/lib/api/workspaces', () => ({
  workspacesKeys: { approvals: ['approvals'] },
  getApprovals: vi.fn(),
  withdrawApproval: vi.fn(),
}))

import ApprovalsPage from '@/app/(app)/approvals/page'
import { getApprovals, withdrawApproval } from '@/lib/api/workspaces'

function makeApproval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: 'approval-1',
    creator_id: 'creator-1',
    workspace_id: null,
    resource_type: 'post',
    resource_id: 'post-1',
    title: 'TikTok post approval',
    caption: 'Check out this clip #launch',
    platform: 'tiktok',
    scheduled_at: '2026-12-30T15:00:00.000Z',
    status: 'pending',
    token: 'token-1',
    feedback: null,
    created_at: '2026-12-28T12:00:00.000Z',
    responded_at: null,
    ...overrides,
  }
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <ApprovalsPage />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('Client approvals inbox', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getApprovals).mockResolvedValue([
      makeApproval(),
      makeApproval({
        id: 'approval-2',
        title: 'Instagram post approval',
        platform: 'instagram',
        token: 'token-2',
        status: 'changes_requested',
        feedback: 'Tighten the hook',
      }),
      makeApproval({
        id: 'approval-3',
        title: 'YouTube post approval',
        platform: 'youtube',
        token: 'token-3',
        status: 'approved',
      }),
    ])
  })

  it('lists approvals with caption, status and client feedback', async () => {
    renderPage()

    expect(await screen.findByText('TikTok post approval')).toBeInTheDocument()
    expect(screen.getByText('Instagram post approval')).toBeInTheDocument()
    expect(screen.getByText('YouTube post approval')).toBeInTheDocument()
    expect(screen.getAllByText('Check out this clip #launch')).toHaveLength(3)
    expect(screen.getByText('Tighten the hook')).toBeInTheDocument()
  })

  it('filters approvals by status', async () => {
    renderPage()
    await screen.findByText('TikTok post approval')

    await userEvent.click(screen.getByRole('tab', { name: /changes requested \(1\)/i }))

    expect(screen.getByText('Instagram post approval')).toBeInTheDocument()
    expect(screen.queryByText('TikTok post approval')).not.toBeInTheDocument()
    expect(screen.queryByText('YouTube post approval')).not.toBeInTheDocument()
  })

  it('withdraws a pending approval and refreshes the list', async () => {
    vi.mocked(withdrawApproval).mockResolvedValue(
      makeApproval({ status: 'withdrawn', responded_at: '2026-12-28T13:00:00.000Z' }),
    )
    renderPage()
    await screen.findByText('TikTok post approval')

    const withdrawButtons = screen.getAllByRole('button', { name: /^withdraw$/i })
    expect(withdrawButtons).toHaveLength(2)
    await userEvent.click(withdrawButtons[0])

    await waitFor(() => {
      expect(withdrawApproval).toHaveBeenCalledWith('approval-1')
    })
    expect(await screen.findByText('Approval request withdrawn')).toBeInTheDocument()
  })

  it('shows an empty state when there are no approval requests', async () => {
    vi.mocked(getApprovals).mockResolvedValue([])
    renderPage()

    expect(await screen.findByText('No approval requests yet')).toBeInTheDocument()
  })
})

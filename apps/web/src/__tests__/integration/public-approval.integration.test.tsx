/**
 * Integration test: Public client approval page
 * media preview → caption → approve / request changes
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'

vi.mock('next/navigation', () => ({
  useParams: () => ({ token: 'token-1' }),
}))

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

vi.mock('@/lib/api/workspaces', () => ({
  getPublicApproval: vi.fn(),
  getApprovalPreview: vi.fn(),
  respondToPublicApproval: vi.fn(),
}))

import ApprovePage from '@/app/approve/[token]/page'
import {
  getApprovalPreview,
  getPublicApproval,
  respondToPublicApproval,
} from '@/lib/api/workspaces'

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ApprovePage />
    </QueryClientProvider>,
  )
}

describe('Public client approval page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getPublicApproval).mockResolvedValue({
      title: 'TikTok post approval',
      caption: 'Check out this clip #launch',
      platform: 'tiktok',
      scheduled_at: '2026-12-30T15:00:00.000Z',
      status: 'pending',
      feedback: null,
      created_at: '2026-12-28T12:00:00.000Z',
      responded_at: null,
    })
    vi.mocked(getApprovalPreview).mockResolvedValue({
      url: 'https://storage.googleapis.com/signed/clip.mp4',
      media_type: 'video',
      format: 'mp4',
      filename: 'clip.mp4',
    })
    vi.mocked(respondToPublicApproval).mockResolvedValue({
      status: 'approved',
      feedback: null,
      responded_at: '2026-12-28T13:00:00.000Z',
    })
  })

  it('shows the media preview, caption and approves the post', async () => {
    const { container } = renderPage()

    expect(await screen.findByText('TikTok post approval')).toBeInTheDocument()
    expect(screen.getByText('Check out this clip #launch')).toBeInTheDocument()

    await waitFor(() => {
      expect(container.querySelector('video')).toHaveAttribute(
        'src',
        'https://storage.googleapis.com/signed/clip.mp4',
      )
    })

    await userEvent.click(screen.getByRole('button', { name: /^approve$/i }))

    await waitFor(() => {
      expect(respondToPublicApproval).toHaveBeenCalledWith('token-1', 'approved', undefined)
    })
    expect(await screen.findByText(/this post was approved/i)).toBeInTheDocument()
  })

  it('renders image previews', async () => {
    vi.mocked(getApprovalPreview).mockResolvedValue({
      url: 'https://storage.googleapis.com/signed/image.png',
      media_type: 'image',
      format: 'png',
      filename: 'image.png',
    })
    const { container } = renderPage()

    await waitFor(() => {
      expect(container.querySelector('img')).toHaveAttribute(
        'src',
        'https://storage.googleapis.com/signed/image.png',
      )
    })
  })

  it('submits requested changes with feedback', async () => {
    vi.mocked(respondToPublicApproval).mockResolvedValue({
      status: 'changes_requested',
      feedback: 'Tighten the hook',
      responded_at: '2026-12-28T13:00:00.000Z',
    })
    renderPage()

    await screen.findByText('TikTok post approval')
    await userEvent.type(screen.getByLabelText('Feedback'), 'Tighten the hook')
    await userEvent.click(screen.getByRole('button', { name: /request changes/i }))

    await waitFor(() => {
      expect(respondToPublicApproval).toHaveBeenCalledWith(
        'token-1',
        'changes_requested',
        'Tighten the hook',
      )
    })
    expect(await screen.findByText(/changes were requested/i)).toBeInTheDocument()
  })
})

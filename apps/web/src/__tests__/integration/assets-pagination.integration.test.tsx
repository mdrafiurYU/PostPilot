/**
 * Integration test: Assets list pagination
 * first page → next → previous, with server-provided total
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import type { Asset } from '@/types'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) =>
    React.createElement('a', { href, ...props }, children),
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

vi.mock('@/lib/api/assets', () => ({
  assetsKeys: {
    all: ['assets'],
    detail: (id: string) => ['assets', id],
    adaptations: (id: string) => ['assets', id, 'adaptations'],
  },
  getAssets: vi.fn(),
}))

// Keep the page focused on the list/pagination.
vi.mock('@/components/upload/UploadDropzone', () => ({
  UploadDropzone: () => React.createElement('div', { 'data-testid': 'upload-dropzone' }),
}))

import AssetsPage from '@/app/(app)/assets/page'
import { getAssets } from '@/lib/api/assets'

function makeAsset(i: number): Asset {
  return {
    id: `asset-${i}`,
    creator_id: 'creator-1',
    filename: `video-${i}.mp4`,
    media_type: 'video',
    format: 'mp4',
    file_size_bytes: 1000,
    s3_key: `assets/asset-${i}/original/video.mp4`,
    status: 'ready',
    created_at: new Date(),
    updated_at: new Date(),
  }
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <AssetsPage />
    </QueryClientProvider>,
  )
}

describe('Assets list pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const all = Array.from({ length: 25 }, (_, i) => makeAsset(i))
    vi.mocked(getAssets).mockImplementation(async (_creatorId, params) => {
      const limit = params?.limit ?? 100
      const offset = params?.offset ?? 0
      return { assets: all.slice(offset, offset + limit), total: all.length, limit, offset }
    })
  })

  it('shows the range, moves to the next page and back', async () => {
    renderPage()

    expect(await screen.findByText('Showing 1–20 of 25')).toBeInTheDocument()
    expect(getAssets).toHaveBeenCalledWith('creator-1', { limit: 20, offset: 0 })
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: /next/i }))

    await waitFor(() => {
      expect(getAssets).toHaveBeenLastCalledWith('creator-1', { limit: 20, offset: 20 })
    })
    expect(await screen.findByText('Showing 21–25 of 25')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: /previous/i }))

    await waitFor(() => {
      expect(getAssets).toHaveBeenLastCalledWith('creator-1', { limit: 20, offset: 0 })
    })
    expect(await screen.findByText('Showing 1–20 of 25')).toBeInTheDocument()
  })

  it('shows the empty state and no pagination when there are no assets', async () => {
    vi.mocked(getAssets).mockResolvedValue({ assets: [], total: 0, limit: 20, offset: 0 })

    renderPage()

    expect(await screen.findByText(/no assets yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument()
  })
})

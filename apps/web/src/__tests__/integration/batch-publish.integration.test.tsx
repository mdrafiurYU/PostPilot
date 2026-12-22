/**
 * Integration test: Batch publish flow
 * create posts → create batch → SSE messages → per-post status updates in UI
 * Requirements: 3.8
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'

// Mock batches API
vi.mock('@/lib/api/batches', () => ({
  batchesKeys: { detail: (id: string) => ['batches', id] },
  createBatch: vi.fn(),
  getBatch: vi.fn(),
}))

// Mock posts API
vi.mock('@/lib/api/posts', () => ({
  createPost: vi.fn(),
}))

// Mock assets + channels APIs used by the composer pickers
vi.mock('@/lib/api/assets', () => ({
  assetsKeys: { all: ['assets'] },
  getAssets: vi.fn(async () => ({
    assets: [{ id: 'asset-1', filename: 'video.mp4' }],
    total: 1,
    limit: 200,
    offset: 0,
  })),
}))

vi.mock('@/lib/api/channels', () => ({
  channelsKeys: { all: ['channels'] },
  getChannels: vi.fn(async () => [
    { id: 'ch-1', platform: 'tiktok', platform_username: 'creator' },
  ]),
}))

// Mock apiClient
vi.mock('@/lib/apiClient', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
}))

// Mock next-auth/react: useSession returns a fixed token
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({
    data: {
      accessToken: 'test-jwt-token',
      creatorId: 'creator-1',
      user: { id: 'creator-1', email: 'test@example.com', name: 'Test' },
      expires: new Date().toISOString(),
    },
    status: 'authenticated',
  })),
}))

import { createBatch } from '@/lib/api/batches'
import { createPost } from '@/lib/api/posts'
import { BatchComposer } from '@/components/composer/BatchComposer'
import { ToastProvider } from '@/components/ui/toast'

// ─── SSE reader mock ─────────────────────────────────────────────────────────

class MockReader {
  private queue: Uint8Array[] = []
  private resolvers: Array<(v: { done: boolean; value?: Uint8Array }) => void> = []

  read(): Promise<{ done: boolean; value?: Uint8Array }> {
    if (this.queue.length > 0) {
      return Promise.resolve({ done: false, value: this.queue.shift() })
    }
    return new Promise((resolve) => this.resolvers.push(resolve))
  }

  push(text: string) {
    const chunk = new TextEncoder().encode(text)
    const resolve = this.resolvers.shift()
    if (resolve) resolve({ done: false, value: chunk })
    else this.queue.push(chunk)
  }
}

let reader: MockReader
let fetchMock: ReturnType<typeof vi.fn>

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
}

function renderComposer() {
  const qc = makeQueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <BatchComposer />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

async function fillFirstPost() {
  await waitFor(() => {
    const selects = screen.getAllByRole('combobox')
    expect(selects[0].querySelector('option[value="asset-1"]')).toBeTruthy()
    expect(selects[1].querySelector('option[value="ch-1"]')).toBeTruthy()
  })

  const selects = screen.getAllByRole('combobox')
  await userEvent.selectOptions(selects[0], 'asset-1')
  await userEvent.selectOptions(selects[1], 'ch-1')
  await userEvent.type(screen.getByLabelText('Schedule for post 1'), '2030-01-01T10:00')
}

describe('Batch publish flow integration', () => {
  beforeEach(() => {
    reader = new MockReader()
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: { getReader: () => reader },
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.clearAllMocks()
    vi.mocked(createPost).mockResolvedValue({
      id: 'post-1',
      creator_id: 'creator-1',
      channel_id: 'ch-1',
      scheduled_at: new Date(Date.now() + 86400000),
      status: 'scheduled',
      retry_count: 0,
      created_at: new Date(),
      updated_at: new Date(),
    })
    vi.mocked(createBatch).mockResolvedValue({
      id: 'batch-abc',
      creator_id: 'creator-1',
      name: 'Batch',
      post_ids: ['post-1'],
      status: 'scheduled',
      created_at: new Date(),
      updated_at: new Date(),
    })
  })

  it('creates posts and a batch after submission', async () => {
    renderComposer()

    await waitFor(() => {
      expect(screen.getByText('video.mp4')).toBeInTheDocument()
    })

    const selects = screen.getAllByRole('combobox')
    await userEvent.selectOptions(selects[0], 'asset-1')
    await userEvent.selectOptions(selects[1], 'ch-1')

    await fillFirstPost()
    await userEvent.click(screen.getByRole('button', { name: /create batch/i }))

    await waitFor(() => {
      expect(createPost).toHaveBeenCalledWith(
        expect.objectContaining({ creator_id: 'creator-1', asset_id: 'asset-1', channel_id: 'ch-1' }),
      )
      expect(createBatch).toHaveBeenCalledWith(
        expect.objectContaining({ creator_id: 'creator-1', post_ids: ['post-1'] }),
      )
    })

    await waitFor(() => {
      expect(screen.getByText(/batch created successfully/i)).toBeInTheDocument()
    })
  })

  it('opens the SSE stream for the batch after creation', async () => {
    renderComposer()

    await fillFirstPost()
    await userEvent.click(screen.getByRole('button', { name: /create batch/i }))

    await waitFor(() => {
      expect(screen.getByText(/batch created successfully/i)).toBeInTheDocument()
    })

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/batches/batch-abc/stream'),
        expect.objectContaining({
          headers: { Authorization: 'Bearer test-jwt-token' },
        }),
      )
    })
  })

  it('displays per-post status updates received via SSE', async () => {
    renderComposer()

    await fillFirstPost()
    await userEvent.click(screen.getByRole('button', { name: /create batch/i }))
    await waitFor(() => {
      expect(screen.getByText(/batch created successfully/i)).toBeInTheDocument()
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())

    act(() => {
      reader.push('data: {"postId":"post-001","status":"publishing"}\n\n')
    })
    await waitFor(() => {
      expect(screen.getByText('publishing')).toBeInTheDocument()
    })

    act(() => {
      reader.push('data: {"postId":"post-001","status":"published"}\n\n')
    })
    await waitFor(() => {
      expect(screen.getByText('published')).toBeInTheDocument()
    })
  })

  it('shows multiple post statuses simultaneously', async () => {
    renderComposer()

    await fillFirstPost()
    await userEvent.click(screen.getByRole('button', { name: /create batch/i }))
    await waitFor(() => {
      expect(screen.getByText(/batch created successfully/i)).toBeInTheDocument()
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())

    act(() => {
      reader.push(
        'data: {"postId":"post-A","status":"published"}\n\ndata: {"postId":"post-B","status":"failed"}\n\n',
      )
    })

    await waitFor(() => {
      expect(screen.getByText('published')).toBeInTheDocument()
      expect(screen.getByText('failed')).toBeInTheDocument()
    })
  })

  it('shows inline error when adding more than 50 posts', async () => {
    renderComposer()

    const addButton = screen.getByRole('button', { name: /add post/i })

    for (let i = 0; i < 49; i++) {
      await userEvent.click(addButton)
    }

    await userEvent.click(addButton)

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
  })

  it('includes JWT token in the SSE request', async () => {
    renderComposer()

    await fillFirstPost()
    await userEvent.click(screen.getByRole('button', { name: /create batch/i }))

    await waitFor(() => {
      const call = fetchMock.mock.calls.find((c) =>
        String(c[0]).includes('/batches/batch-abc/stream'),
      )
      expect(call).toBeDefined()
      expect((call![1] as { headers: Record<string, string> }).headers.Authorization).toBe(
        'Bearer test-jwt-token',
      )
    })
  })
})

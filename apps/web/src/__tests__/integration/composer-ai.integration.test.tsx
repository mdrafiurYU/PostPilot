/**
 * Integration test: Composer AI caption rewrite
 * rewrite → preview → apply/dismiss, mode selection, error handling
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { CaptionEditor } from '@/components/composer/CaptionEditor'
import { rewriteCaption } from '@/lib/api/composer'
import type { Platform } from '@/types'

vi.mock('@/lib/api/composer', () => ({
  rewriteCaption: vi.fn(),
}))

function CaptionHarness({
  initialValue = 'Big news: our new drop is live today.',
  platform = 'instagram',
}: {
  initialValue?: string
  platform?: Platform
}) {
  const [value, setValue] = useState(initialValue)
  return <CaptionEditor value={value} onChange={setValue} platform={platform} />
}

describe('Composer AI rewrite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rewrites the caption and applies the suggestion', async () => {
    vi.mocked(rewriteCaption).mockResolvedValue({
      caption: 'New drop alert. Shop the collection now.',
      model: 'test/model',
    })
    render(<CaptionHarness />)

    await userEvent.click(screen.getByRole('button', { name: /rewrite with ai/i }))

    await waitFor(() => {
      expect(rewriteCaption).toHaveBeenCalledWith({
        caption: 'Big news: our new drop is live today.',
        platform: 'instagram',
        mode: 'improve',
      })
    })

    const suggestion = await screen.findByRole('region', { name: /ai suggestion/i })
    expect(suggestion).toHaveTextContent('New drop alert. Shop the collection now.')

    await userEvent.click(screen.getByRole('button', { name: /use suggestion/i }))

    expect(screen.getByLabelText('Caption')).toHaveValue('New drop alert. Shop the collection now.')
    expect(screen.queryByRole('region', { name: /ai suggestion/i })).not.toBeInTheDocument()
  })

  it('sends the selected rewrite style', async () => {
    vi.mocked(rewriteCaption).mockResolvedValue({ caption: 'Shorter caption.' })
    render(<CaptionHarness />)

    await userEvent.selectOptions(screen.getByLabelText('Rewrite style'), 'shorten')
    await userEvent.click(screen.getByRole('button', { name: /rewrite with ai/i }))

    await waitFor(() => {
      expect(rewriteCaption).toHaveBeenCalledWith(expect.objectContaining({ mode: 'shorten' }))
    })
  })

  it('dismisses a suggestion without changing the caption', async () => {
    vi.mocked(rewriteCaption).mockResolvedValue({ caption: 'Suggested rewrite.' })
    render(<CaptionHarness />)

    await userEvent.click(screen.getByRole('button', { name: /rewrite with ai/i }))
    await screen.findByRole('region', { name: /ai suggestion/i })

    await userEvent.click(screen.getByRole('button', { name: /dismiss/i }))

    expect(screen.queryByRole('region', { name: /ai suggestion/i })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Caption')).toHaveValue('Big news: our new drop is live today.')
  })

  it('disables rewrite until a caption is present', () => {
    render(<CaptionHarness initialValue="   " />)
    expect(screen.getByRole('button', { name: /rewrite with ai/i })).toBeDisabled()
  })

  it('shows the API error when the rewrite fails', async () => {
    vi.mocked(rewriteCaption).mockRejectedValue(
      new Error('AI rewrite is unavailable right now. Please try again.'),
    )
    render(<CaptionHarness />)

    await userEvent.click(screen.getByRole('button', { name: /rewrite with ai/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'AI rewrite is unavailable right now. Please try again.',
    )
    expect(screen.queryByRole('region', { name: /ai suggestion/i })).not.toBeInTheDocument()
  })
})

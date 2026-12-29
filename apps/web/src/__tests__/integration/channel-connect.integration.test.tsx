/**
 * Integration test: channel connect button
 * authenticated connect request → browser redirect / error display
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios from 'axios'
import ConnectButton from '@/components/channels/ConnectButton'
import { startChannelConnect } from '@/lib/api/channels'

vi.mock('@/lib/api/channels', () => ({
  startChannelConnect: vi.fn(),
}))

describe('Channel connect', () => {
  const assign = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(window, 'location', {
      writable: true,
      configurable: true,
      value: { ...window.location, assign },
    })
  })

  it('requests an OAuth URL through the authenticated API and redirects', async () => {
    const authorizationUrl = 'https://www.tiktok.com/v2/auth/authorize/?client_key=ck&state=s1'
    vi.mocked(startChannelConnect).mockResolvedValue(authorizationUrl)

    render(<ConnectButton platform="tiktok" channelCount={0} creatorId="creator-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Connect TikTok' }))

    await waitFor(() => {
      expect(startChannelConnect).toHaveBeenCalledWith('tiktok')
      expect(assign).toHaveBeenCalledWith(authorizationUrl)
    })
  })

  it('shows the server error when the provider is not configured', async () => {
    vi.mocked(startChannelConnect).mockRejectedValue(
      new axios.AxiosError(
        'Request failed with status code 503',
        'ERR_BAD_RESPONSE',
        undefined,
        undefined,
        {
          status: 503,
          statusText: 'Service Unavailable',
          headers: {},
          config: {} as never,
          data: { error: 'TikTok OAuth is not configured yet.' },
        },
      ),
    )

    render(<ConnectButton platform="tiktok" channelCount={0} creatorId="creator-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Connect TikTok' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'TikTok OAuth is not configured yet.',
    )
  })

  it('requires a signed-in creator before connecting', () => {
    render(<ConnectButton platform="instagram" channelCount={0} />)
    expect(screen.getByRole('button', { name: 'Connect Instagram' })).toBeDisabled()
  })
})

'use client'

import { useState } from 'react'
import axios from 'axios'
import type { Platform } from '@/types'
import { startChannelConnect } from '@/lib/api/channels'

function connectErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: unknown } | undefined
    if (typeof data?.error === 'string' && data.error) return data.error
    return 'Unable to start the channel connection. Please try again.'
  }
  if (error instanceof Error && error.message) return error.message
  return 'Unable to start the channel connection. Please try again.'
}

export function useChannelConnect(platform: Platform) {
  const [isConnecting, setIsConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function connect() {
    if (isConnecting) return
    setIsConnecting(true)
    setError(null)
    try {
      const url = await startChannelConnect(platform)
      window.location.assign(url)
    } catch (err) {
      setError(connectErrorMessage(err))
      setIsConnecting(false)
    }
  }

  return { connect, isConnecting, error }
}

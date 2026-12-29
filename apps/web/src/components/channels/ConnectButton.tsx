'use client'

import { canConnectChannel } from '@/lib/validation'
import { useChannelConnect } from '@/hooks/useChannelConnect'
import { Button } from '@/components/ui/button'
import type { Platform } from '@/types'

interface ConnectButtonProps {
  platform: Platform
  channelCount: number
  creatorId?: string
}

const PLATFORM_LABELS: Record<Platform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
}

export default function ConnectButton({ platform, channelCount, creatorId }: ConnectButtonProps) {
  const withinLimit = canConnectChannel(channelCount)
  const canConnect = withinLimit && !!creatorId
  const label = PLATFORM_LABELS[platform]
  const { connect, isConnecting, error } = useChannelConnect(platform)

  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant={canConnect ? 'default' : 'outline'}
        onClick={connect}
        disabled={!canConnect || isConnecting}
      >
        {isConnecting ? `Connecting ${label}…` : `Connect ${label}`}
      </Button>
      {error && (
        <p className="max-w-xs text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      {!withinLimit && (
        <p className="text-xs text-gray-500">
          Per-platform limit of 10 channels reached for {label}.
        </p>
      )}
      {withinLimit && !creatorId && (
        <p className="text-xs text-gray-500">Sign in to connect a channel.</p>
      )}
    </div>
  )
}

'use client'

import { canConnectChannel } from '@/lib/validation'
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
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000'
  const label = PLATFORM_LABELS[platform]

  function handleClick() {
    if (!creatorId) return
    window.location.href = `${apiUrl}/auth/${platform}/connect?creator_id=${encodeURIComponent(creatorId)}`
  }

  return (
    <div className="flex flex-col gap-1">
      <Button variant={canConnect ? 'default' : 'outline'} onClick={handleClick} disabled={!canConnect}>
        Connect {label}
      </Button>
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

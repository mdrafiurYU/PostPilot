'use client'

import { useSession } from 'next-auth/react'
import { Briefcase, Camera, Link2, Music2, ThumbsUp, Video } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useChannelConnect } from '@/hooks/useChannelConnect'
import type { Channel } from '@/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

interface ChannelCardProps {
  channel: Channel
  onDisconnect: (channelId: string) => void
}

const PLATFORM_ICONS: Record<string, LucideIcon> = {
  tiktok: Music2,
  instagram: Camera,
  youtube: Video,
  linkedin: Briefcase,
  facebook: ThumbsUp,
}

const STATUS: Record<
  Channel['status'],
  { label: string; variant: 'success' | 'destructive' | 'secondary' }
> = {
  active: { label: 'Active', variant: 'success' },
  token_expired: { label: 'Token expired', variant: 'destructive' },
  disconnected: { label: 'Disconnected', variant: 'secondary' },
}

function formatDate(date?: string | Date): string {
  if (!date) return 'Not connected'
  try {
    return new Date(date).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return 'Not connected'
  }
}

export default function ChannelCard({ channel, onDisconnect }: ChannelCardProps) {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const Icon = PLATFORM_ICONS[channel.platform] ?? Link2
  const status = STATUS[channel.status]
  const { connect, isConnecting, error: connectError } = useChannelConnect(channel.platform)

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Icon className="h-4 w-4" />
          </span>
          <div className="flex flex-col">
            <span className="text-sm font-semibold capitalize text-gray-900">
              {channel.platform}
            </span>
            <span className="text-sm text-gray-600">@{channel.platform_username}</span>
          </div>
        </div>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>

      <div className="text-xs text-gray-500">
        Token expires:{' '}
        <span className="font-medium text-gray-700">{formatDate(channel.token_expires_at)}</span>
      </div>

      {channel.status === 'token_expired' && (
        <div className="flex flex-col gap-2 rounded-md border border-red-200 bg-red-50 p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-red-700">Re-authentication required.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 border-red-300 text-red-700 hover:bg-red-100"
              onClick={connect}
              disabled={!creatorId || isConnecting}
            >
              {isConnecting ? 'Redirecting…' : 'Re-authenticate'}
            </Button>
          </div>
          {connectError && (
            <p className="text-xs text-red-700" role="alert">
              {connectError}
            </p>
          )}
        </div>
      )}

      {channel.status !== 'disconnected' && (
        <Dialog>
          <DialogTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="self-start border-red-300 text-red-600 hover:bg-red-50"
            >
              Disconnect
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Disconnect {channel.platform_username}?</DialogTitle>
            <DialogDescription>
              Disconnecting this channel will cancel all pending scheduled posts for{' '}
              <strong>@{channel.platform_username}</strong> on{' '}
              <strong className="capitalize">{channel.platform}</strong>. This action cannot be
              undone.
            </DialogDescription>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <Button variant="destructive" onClick={() => onDisconnect(channel.id)}>
                Disconnect
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  )
}

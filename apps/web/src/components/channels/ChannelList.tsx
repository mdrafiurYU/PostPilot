'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { Link2 } from 'lucide-react'
import { getChannels, deleteChannel, channelsKeys } from '@/lib/api/channels'
import ChannelCard from './ChannelCard'
import ConnectButton from './ConnectButton'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import type { Platform } from '@/types'

const PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook']

function ChannelListSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-36 rounded-xl" />
      ))}
    </div>
  )
}

export default function ChannelList() {
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const creatorId = session?.creatorId

  const { data: channels, isLoading, isError, refetch } = useQuery({
    queryKey: channelsKeys.all,
    queryFn: () => getChannels(creatorId!),
    enabled: !!creatorId,
  })

  const disconnectMutation = useMutation({
    mutationFn: (channelId: string) => deleteChannel(channelId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: channelsKeys.all })
    },
  })

  function handleDisconnect(channelId: string) {
    disconnectMutation.mutate(channelId)
  }

  if (isLoading) {
    return (
      <div className="space-y-8">
        <ChannelListSkeleton />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 p-4">
        <p className="text-sm text-red-700">Failed to load channels. Please try again.</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          className="border-red-300 text-red-700 hover:bg-red-100"
        >
          Retry
        </Button>
      </div>
    )
  }

  const channelList = channels ?? []

  // Count channels per platform for ConnectButton limit enforcement
  const countByPlatform = PLATFORMS.reduce<Record<Platform, number>>(
    (acc, p) => {
      acc[p] = channelList.filter((c) => c.platform === p).length
      return acc
    },
    {} as Record<Platform, number>
  )

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-4 text-base font-semibold text-gray-900">Connected channels</h2>
        {channelList.length === 0 ? (
          <EmptyState
            icon={Link2}
            title="No channels connected"
            description="Connect a platform below to start publishing."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {channelList.map((channel) => (
              <ChannelCard
                key={channel.id}
                channel={channel}
                onDisconnect={handleDisconnect}
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-4 text-base font-semibold text-gray-900">Connect a channel</h2>
        <div className="flex flex-wrap gap-3">
          {PLATFORMS.map((platform) => (
            <ConnectButton
              key={platform}
              platform={platform}
              channelCount={countByPlatform[platform]}
              creatorId={creatorId}
            />
          ))}
        </div>
      </section>
    </div>
  )
}

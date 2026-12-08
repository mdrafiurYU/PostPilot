'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { getPosts, postsKeys, cancelPost, reschedulePost, retryPost } from '@/lib/api/posts'
import { filterPosts } from '@/lib/posts'
import FilterBar from '@/components/calendar/FilterBar'
import CalendarGrid from '@/components/calendar/CalendarGrid'
import MonthView from '@/components/calendar/MonthView'
import PostDetailDrawer from '@/components/calendar/PostDetailDrawer'
import type { Platform, Channel, Post, PostStatus } from '@/types'

export default function CalendarPage() {
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const [selectedPlatform, setSelectedPlatform] = useState<Platform | undefined>()
  const [selectedChannelId, setSelectedChannelId] = useState<string | undefined>()
  const [selectedStatus, setSelectedStatus] = useState<PostStatus | undefined>()
  const [view, setView] = useState<'list' | 'month'>('list')
  const [month, setMonth] = useState(() => new Date())
  const [selectedPost, setSelectedPost] = useState<Post | null>(null)

  const { data: posts, isLoading, isError, refetch } = useQuery({
    queryKey: postsKeys.all,
    queryFn: () => getPosts(creatorId!),
    enabled: !!creatorId,
  })

  const filteredPosts = filterPosts(
    posts ?? [],
    selectedPlatform,
    selectedChannelId,
    selectedStatus,
  )

  const platforms = Array.from(
    new Set((posts ?? []).map((p) => p.channel?.platform).filter(Boolean) as Platform[])
  )

  const statuses = Array.from(new Set((posts ?? []).map((p) => p.status))) as PostStatus[]

  const channelMap = new Map<string, Channel>()
  for (const post of posts ?? []) {
    if (post.channel && !channelMap.has(post.channel.id)) {
      channelMap.set(post.channel.id, post.channel)
    }
  }
  const channels = Array.from(channelMap.values())

  async function handleCancelPost(id: string) {
    await cancelPost(id)
    queryClient.invalidateQueries({ queryKey: ['posts'] })
  }

  async function handleReschedulePost(id: string, newDate: string) {
    await reschedulePost(id, new Date(newDate))
    queryClient.invalidateQueries({ queryKey: ['posts'] })
  }

  async function handleRetryPost(id: string) {
    await retryPost(id)
    queryClient.invalidateQueries({ queryKey: ['posts'] })
  }

  if (isError) {
    return (
      <div className="p-6">
        <p className="text-sm text-red-600 mb-2">Failed to load posts.</p>
        <button
          onClick={() => refetch()}
          className="text-sm px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar
          platforms={platforms}
          channels={channels}
          statuses={statuses}
          selectedPlatform={selectedPlatform}
          selectedChannelId={selectedChannelId}
          selectedStatus={selectedStatus}
          onPlatformChange={setSelectedPlatform}
          onChannelChange={setSelectedChannelId}
          onStatusChange={setSelectedStatus}
        />
        <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
          {(['list', 'month'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`rounded px-3 py-1 text-sm font-medium capitalize transition-colors ${
                view === v ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === 'list' ? (
        <CalendarGrid
          posts={filteredPosts}
          isLoading={isLoading}
          onCancelPost={handleCancelPost}
          onReschedulePost={handleReschedulePost}
          onRetryPost={handleRetryPost}
          onSelectPost={(post) =>
            setSelectedPost({ ...post, scheduled_at: new Date(post.scheduled_at) })
          }
        />
      ) : (
        <MonthView
          posts={filteredPosts}
          month={month}
          onMonthChange={setMonth}
          onReschedulePost={handleReschedulePost}
        />
      )}

      <PostDetailDrawer
        post={selectedPost}
        onClose={() => setSelectedPost(null)}
        onCancel={handleCancelPost}
        onRetry={handleRetryPost}
        onReschedule={handleReschedulePost}
      />
    </div>
  )
}

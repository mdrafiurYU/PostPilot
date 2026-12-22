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
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast'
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
  const { toast } = useToast()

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

  async function runAction(action: () => Promise<void>, success: string, failure: string) {
    try {
      await action()
      await queryClient.invalidateQueries({ queryKey: ['posts'] })
      toast({ title: success, variant: 'success' })
    } catch (err) {
      toast({
        title: failure,
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      })
    }
  }

  async function handleCancelPost(id: string) {
    await runAction(
      async () => {
        await cancelPost(id)
      },
      'Post cancelled',
      'Could not cancel post',
    )
  }

  async function handleReschedulePost(id: string, newDate: string) {
    await runAction(
      async () => {
        await reschedulePost(id, new Date(newDate))
      },
      'Post rescheduled',
      'Could not reschedule post',
    )
  }

  async function handleRetryPost(id: string) {
    await runAction(
      async () => {
        await retryPost(id)
      },
      'Post queued for retry',
      'Could not retry post',
    )
  }

  if (isError) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>Failed to load posts.</span>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-red-700"
            onClick={() => refetch()}
          >
            Retry
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Calendar</h1>
          <p className="mt-1 text-sm text-gray-500">Your scheduled and published posts.</p>
        </div>
        <Tabs value={view} onValueChange={(value) => setView(value as 'list' | 'month')}>
          <TabsList>
            <TabsTrigger value="list">List</TabsTrigger>
            <TabsTrigger value="month">Month</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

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

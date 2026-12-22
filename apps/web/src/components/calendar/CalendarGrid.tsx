'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CalendarDays } from 'lucide-react'
import type { Post } from '@/types'
import { canCancelOrReschedule } from '@/lib/posts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'

// Frontend-enriched Post — the API returns channel and caption joined in
interface EnrichedPost extends Omit<Post, 'scheduled_at'> {
  scheduled_at: string | Date
  caption?: string
}

interface CalendarGridProps {
  posts: EnrichedPost[]
  isLoading: boolean
  onCancelPost: (postId: string) => void
  onReschedulePost: (postId: string, newDate: string) => void
  onRetryPost: (postId: string) => void
  onSelectPost: (post: EnrichedPost) => void
}

function groupByDate(posts: EnrichedPost[]): Record<string, EnrichedPost[]> {
  return posts.reduce<Record<string, EnrichedPost[]>>((acc, post) => {
    const raw = post.scheduled_at
    const date = typeof raw === 'string' ? raw.slice(0, 10) : raw.toISOString().slice(0, 10)
    if (!acc[date]) acc[date] = []
    acc[date].push(post)
    return acc
  }, {})
}

function formatGroupDate(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00`)
  if (Number.isNaN(date.getTime())) return dateKey
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

function statusVariant(
  status: Post['status'],
): 'default' | 'success' | 'warning' | 'destructive' | 'secondary' {
  switch (status) {
    case 'published':
      return 'success'
    case 'scheduled':
      return 'default'
    case 'publishing':
      return 'warning'
    case 'failed':
      return 'destructive'
    default:
      return 'secondary'
  }
}

function PostCard({
  post,
  onCancelPost,
  onReschedulePost,
  onRetryPost,
  onSelectPost,
}: {
  post: EnrichedPost
  onCancelPost: (id: string) => void
  onReschedulePost: (id: string, newDate: string) => void
  onRetryPost: (id: string) => void
  onSelectPost: (post: EnrichedPost) => void
}) {
  const [rescheduleDate, setRescheduleDate] = useState('')
  const actionable = canCancelOrReschedule(post.status)

  return (
    <Card className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {post.channel?.platform_username ?? post.channel_id}
        </span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => onSelectPost(post)}>
            Details
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/analytics/posts/${post.id}`}>Analytics</Link>
          </Button>
          <Badge variant={statusVariant(post.status)} className="capitalize">
            {post.status}
          </Badge>
        </div>
      </div>

      <p className="text-sm text-gray-700">
        {(post.caption ?? '').length > 80
          ? (post.caption ?? '').slice(0, 80) + '…'
          : (post.caption ?? '')}
      </p>

      {post.status === 'failed' && (
        <div className="flex items-center gap-2">
          {post.last_error && <span className="text-xs text-red-600">{post.last_error}</span>}
          <Button
            size="sm"
            variant="outline"
            className="border-amber-300 text-amber-700 hover:bg-amber-50"
            onClick={() => onRetryPost(post.id)}
          >
            Retry
          </Button>
        </div>
      )}

      {actionable && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="border-red-300 text-red-600 hover:bg-red-50"
            onClick={() => onCancelPost(post.id)}
          >
            Cancel
          </Button>
          <Input
            type="datetime-local"
            value={rescheduleDate}
            onChange={(e) => setRescheduleDate(e.target.value)}
            className="w-auto"
            aria-label="New schedule time"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => rescheduleDate && onReschedulePost(post.id, rescheduleDate)}
            disabled={!rescheduleDate}
          >
            Reschedule
          </Button>
        </div>
      )}
    </Card>
  )
}

export default function CalendarGrid({
  posts,
  isLoading,
  onCancelPost,
  onReschedulePost,
  onRetryPost,
  onSelectPost,
}: CalendarGridProps) {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
    )
  }

  const grouped = groupByDate(posts)
  const dates = Object.keys(grouped).sort()

  if (dates.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="No posts scheduled"
        description="Compose a post and schedule it to see it here."
        action={
          <Button asChild size="sm">
            <Link href="/compose">Compose a post</Link>
          </Button>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {dates.map((date) => (
        <section key={date}>
          <h2 className="mb-2 text-sm font-semibold text-gray-500">{formatGroupDate(date)}</h2>
          <div className="flex flex-col gap-2">
            {grouped[date].map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onCancelPost={onCancelPost}
                onReschedulePost={onReschedulePost}
                onRetryPost={onRetryPost}
                onSelectPost={onSelectPost}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

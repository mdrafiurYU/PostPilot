'use client'

import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  BarChart3,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Link2,
  PenSquare,
  Send,
  Upload,
  Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { analyticsKeys, getDashboard } from '@/lib/api/analytics'
import { assetsKeys, getAssets } from '@/lib/api/assets'
import { channelsKeys, getChannels } from '@/lib/api/channels'
import { getPosts, postsKeys } from '@/lib/api/posts'
import { getNotifications, notificationsKeys } from '@/lib/api/notifications'
import { formatMetric, getAssetStatusDisplay } from '@/lib/validation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import type { Asset, Channel, Post } from '@/types'

function formatDateTime(value?: string | Date | null): string {
  if (!value) return 'Not scheduled'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not scheduled'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function timeAgo(value: string): string {
  const diff = Date.now() - new Date(value).getTime()
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function postBadgeVariant(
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

function assetBadgeVariant(
  status: Asset['status'],
): 'default' | 'success' | 'warning' | 'destructive' {
  if (status === 'ready') return 'success'
  if (status === 'failed') return 'destructive'
  if (['uploading', 'compressing', 'adapting', 'repurposing'].includes(status)) return 'warning'
  return 'default'
}

function channelBadgeVariant(
  status: Channel['status'],
): 'success' | 'destructive' | 'secondary' {
  if (status === 'active') return 'success'
  if (status === 'token_expired') return 'destructive'
  return 'secondary'
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  loading,
}: {
  icon: LucideIcon
  label: string
  value: string
  hint?: string
  loading?: boolean
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-500">{label}</p>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-20" />
      ) : (
        <p className="mt-3 text-2xl font-semibold text-gray-900">{value}</p>
      )}
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </Card>
  )
}

function SectionHeader({
  title,
  href,
  linkLabel = 'View all',
}: {
  title: string
  href?: string
  linkLabel?: string
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {href && (
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
        >
          {linkLabel}
          <ArrowRight className="h-3 w-3" />
        </Link>
      )}
    </div>
  )
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-12 rounded-lg" />
      ))}
    </div>
  )
}

function OnboardingCard({
  steps,
}: {
  steps: Array<{ label: string; description: string; done: boolean; href: string }>
}) {
  const completed = steps.filter((step) => step.done).length
  if (completed === steps.length) return null
  const percent = Math.round((completed / steps.length) * 100)

  return (
    <Card className="border-indigo-100 bg-indigo-50/60 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Get set up</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            {completed} of {steps.length} steps complete
          </p>
        </div>
        <Badge>{percent}%</Badge>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white">
        <div className="h-full rounded-full bg-indigo-500" style={{ width: `${percent}%` }} />
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {steps.map((step) => (
          <li key={step.label}>
            <Link
              href={step.href}
              className="flex items-start gap-2 rounded-lg bg-white/70 p-3 transition-colors hover:bg-white"
            >
              {step.done ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
              ) : (
                <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 border-gray-300" />
              )}
              <span>
                <span
                  className={
                    step.done
                      ? 'text-sm font-medium text-gray-400 line-through'
                      : 'text-sm font-medium text-gray-900'
                  }
                >
                  {step.label}
                </span>
                <span className="mt-0.5 block text-xs text-gray-500">{step.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export default function DashboardPage() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const firstName = session?.user?.name?.split(' ')[0] ?? 'there'

  const dashboardQuery = useQuery({
    queryKey: analyticsKeys.dashboard(creatorId ?? '', '30d'),
    queryFn: () => getDashboard(creatorId!, '30d'),
    enabled: !!creatorId,
  })
  const assetsQuery = useQuery({
    queryKey: [...assetsKeys.all, 'dashboard'],
    queryFn: () => getAssets(creatorId!, { limit: 20 }),
    enabled: !!creatorId,
  })
  const channelsQuery = useQuery({
    queryKey: channelsKeys.all,
    queryFn: () => getChannels(creatorId!),
    enabled: !!creatorId,
  })
  const postsQuery = useQuery({
    queryKey: postsKeys.all,
    queryFn: () => getPosts(creatorId!),
    enabled: !!creatorId,
  })
  const notificationsQuery = useQuery({
    queryKey: notificationsKeys.all,
    queryFn: () => getNotifications(creatorId!),
    enabled: !!creatorId,
  })

  const posts = postsQuery.data ?? []
  const channels = channelsQuery.data ?? []
  const assets = assetsQuery.data?.assets ?? []

  const upcoming = posts
    .filter((post) => post.status === 'scheduled' || post.status === 'draft')
    .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())
    .slice(0, 5)

  const processing = assets
    .filter((asset) => asset.status !== 'ready' && asset.status !== 'failed')
    .slice(0, 5)

  const activity = (notificationsQuery.data ?? []).slice(0, 5)

  const onboardingSteps = [
    {
      label: 'Connect a channel',
      description: 'Link the accounts you publish to.',
      done: channels.length > 0,
      href: '/channels',
    },
    {
      label: 'Upload an asset',
      description: 'Add your first video or image.',
      done: (assetsQuery.data?.total ?? 0) > 0,
      href: '/assets',
    },
    {
      label: 'Schedule a post',
      description: 'Queue something for later.',
      done: posts.some((post) => post.status === 'scheduled'),
      href: '/compose',
    },
    {
      label: 'Review your analytics',
      description: 'See what is working.',
      done: dashboardQuery.data?.views != null,
      href: '/analytics',
    },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Welcome back, {firstName}</h1>
          <p className="mt-1 text-sm text-gray-500">
            Here&apos;s what&apos;s happening across your content.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/assets">
              <Upload className="h-4 w-4" />
              Upload
            </Link>
          </Button>
          <Button asChild>
            <Link href="/compose">
              <PenSquare className="h-4 w-4" />
              Compose
            </Link>
          </Button>
        </div>
      </div>

      <OnboardingCard steps={onboardingSteps} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={BarChart3}
          label="Views (30d)"
          value={formatMetric(dashboardQuery.data?.views)}
          hint="Across all platforms"
          loading={dashboardQuery.isLoading}
        />
        <StatCard
          icon={Zap}
          label="Engagement"
          value={
            dashboardQuery.data?.engagement_rate != null
              ? `${(dashboardQuery.data.engagement_rate * 100).toFixed(1)}%`
              : 'N/A'
          }
          hint="Average rate"
          loading={dashboardQuery.isLoading}
        />
        <StatCard
          icon={Send}
          label="Published posts"
          value={String(posts.filter((post) => post.status === 'published').length)}
          hint={`${posts.length} total posts`}
          loading={postsQuery.isLoading}
        />
        <StatCard
          icon={Link2}
          label="Channels"
          value={String(channels.length)}
          hint={`${channels.filter((channel) => channel.status === 'active').length} active`}
          loading={channelsQuery.isLoading}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <SectionHeader title="Upcoming posts" href="/calendar" />
          {postsQuery.isLoading ? (
            <ListSkeleton />
          ) : upcoming.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Nothing scheduled"
              description="Schedule a post and it will show up here."
              action={
                <Button asChild size="sm">
                  <Link href="/compose">Compose a post</Link>
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-gray-100">
              {upcoming.map((post) => (
                <li key={post.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">
                      {post.channel?.platform_username ?? post.channel_id}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(post.scheduled_at)}
                    </p>
                  </div>
                  <Badge variant={postBadgeVariant(post.status)} className="capitalize">
                    {post.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <SectionHeader title="Channels" href="/channels" />
          {channelsQuery.isLoading ? (
            <ListSkeleton rows={2} />
          ) : channels.length === 0 ? (
            <EmptyState
              icon={Link2}
              title="No channels"
              description="Connect an account to start publishing."
              action={
                <Button asChild size="sm">
                  <Link href="/channels">Connect a channel</Link>
                </Button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {channels.slice(0, 5).map((channel) => (
                <li key={channel.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium capitalize text-gray-900">
                      {channel.platform}
                    </p>
                    <p className="truncate text-xs text-gray-500">@{channel.platform_username}</p>
                  </div>
                  <Badge variant={channelBadgeVariant(channel.status)}>
                    {channel.status === 'token_expired' ? 'Expired' : channel.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <SectionHeader title="Processing assets" href="/assets" />
          {assetsQuery.isLoading ? (
            <ListSkeleton />
          ) : processing.length === 0 ? (
            <EmptyState
              icon={ImageIcon}
              title="Nothing processing"
              description="Uploaded media will appear here while it is being adapted."
            />
          ) : (
            <ul className="divide-y divide-gray-100">
              {processing.map((asset) => (
                <li key={asset.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">{asset.filename}</p>
                    <p className="mt-0.5 text-xs capitalize text-gray-500">{asset.media_type}</p>
                  </div>
                  <Badge variant={assetBadgeVariant(asset.status)}>
                    {getAssetStatusDisplay(asset.status).label}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <SectionHeader title="Recent activity" href="/notifications" />
          {notificationsQuery.isLoading ? (
            <ListSkeleton />
          ) : activity.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No activity yet"
              description="Updates about your posts, assets and channels will show up here."
            />
          ) : (
            <ul className="divide-y divide-gray-100">
              {activity.map((notification) => (
                <li key={notification.id} className="flex items-start gap-3 py-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                    <Bell className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm text-gray-800">{notification.message}</p>
                    <p className="mt-0.5 text-xs text-gray-400">
                      {timeAgo(notification.created_at)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}

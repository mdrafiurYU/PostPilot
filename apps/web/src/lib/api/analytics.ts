import { apiClient } from '@/lib/apiClient'
import type {
  DashboardMetrics,
  DashboardSeriesPoint,
  Insight,
  PlatformMetricsSummary,
  PostMetrics,
} from '@/types'

export const analyticsKeys = {
  dashboard: (creatorId: string, range: '7d' | '30d' | '90d') =>
    ['analytics', 'dashboard', creatorId, range] as const,
  postMetrics: (id: string) => ['analytics', 'posts', id, 'metrics'] as const,
  postInsight: (id: string) => ['analytics', 'posts', id, 'insight'] as const,
  channelRecommendation: (id: string) =>
    ['analytics', 'channels', id, 'recommendation'] as const,
}

// The analytics service accepts numeric day ranges (7, 30, 90).
const RANGE_DAYS: Record<'7d' | '30d' | '90d', string> = {
  '7d': '7',
  '30d': '30',
  '90d': '90',
}

interface DashboardResponse {
  creator_id: string
  range_days: number
  since: string
  post_count: number
  metrics_count: number
  aggregate: {
    total_views: number | null
    total_likes: number | null
    total_comments: number | null
    total_shares: number | null
    avg_watch_time_seconds: number | null
    avg_engagement_rate: number | null
  }
  series?: DashboardSeriesPoint[]
  by_platform?: PlatformMetricsSummary[]
}

export async function getDashboard(
  creatorId: string,
  range: '7d' | '30d' | '90d'
): Promise<DashboardMetrics> {
  const res = await apiClient.get<DashboardResponse>('/analytics/dashboard', {
    params: { creator_id: creatorId, range: RANGE_DAYS[range] },
  })
  const { aggregate, series, by_platform } = res.data
  return {
    views: aggregate.total_views,
    likes: aggregate.total_likes,
    comments: aggregate.total_comments,
    shares: aggregate.total_shares,
    watch_time_seconds: aggregate.avg_watch_time_seconds,
    engagement_rate: aggregate.avg_engagement_rate,
    date_range: range,
    series: series ?? [],
    by_platform: by_platform ?? [],
  }
}

export async function getPostMetrics(postId: string): Promise<PostMetrics> {
  const res = await apiClient.get<PostMetrics>(`/analytics/posts/${postId}/metrics`)
  return res.data
}

export async function getPostInsight(postId: string): Promise<Insight> {
  const res = await apiClient.get<Insight>(`/analytics/posts/${postId}/insight`)
  return res.data
}

export async function getChannelRecommendation(channelId: string): Promise<string[]> {
  const res = await apiClient.get<{ channel_id: string; recommendation: string }>(
    `/analytics/channels/${channelId}/recommendation`
  )
  return res.data.recommendation
    .split(/(?:,\s+|\.\s+)/)
    .map((part) => part.trim())
    .filter(Boolean)
}

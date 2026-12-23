import { apiClient } from '@/lib/apiClient'

export interface PerformanceProfile {
  creator_id: string
  total_posts: number
  avg_engagement_rate: number | null
  best_platform: string | null
  best_hour: number | null
  best_day: number | null
  top_hashtags: string[]
  top_captions: string[]
  updated_at?: string
}

export const performanceMemoryKeys = {
  detail: (creatorId: string) => ['performance-memory', creatorId] as const,
}

export async function getPerformanceMemory(creatorId: string): Promise<PerformanceProfile> {
  const res = await apiClient.get<PerformanceProfile>('/analytics/performance-memory', {
    params: { creator_id: creatorId },
  })
  return res.data
}

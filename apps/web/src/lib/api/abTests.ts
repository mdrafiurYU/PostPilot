import { apiClient } from '@/lib/apiClient'

export interface AbTest {
  id: string
  creator_id: string
  name: string
  status: string
  winner_variant?: string | null
  created_at: string
  updated_at: string
}

export interface AbVariantMetrics {
  variant_label: string | null
  post_count: number
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  engagement_rate: number | null
}

export interface AbTestResults {
  ab_test_id: string
  variants: AbVariantMetrics[]
  winner_variant: string | null
}

export const abTestsKeys = {
  all: ['ab-tests'] as const,
  results: (id: string) => ['ab-tests', id, 'results'] as const,
}

export async function createAbTest(name: string): Promise<AbTest> {
  const res = await apiClient.post<AbTest>('/ab-tests', { name })
  return res.data
}

export async function getAbTests(): Promise<AbTest[]> {
  const res = await apiClient.get<AbTest[]>('/ab-tests')
  return res.data
}

export async function getAbTestResults(id: string): Promise<AbTestResults> {
  const res = await apiClient.get<AbTestResults>(`/analytics/ab-tests/${id}`)
  return res.data
}

export async function declareAbTestWinner(id: string, winnerVariant: string): Promise<void> {
  await apiClient.patch(`/ab-tests/${id}`, { winner_variant: winnerVariant })
}

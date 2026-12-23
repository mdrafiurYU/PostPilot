/**
 * Integration test: Analytics chart metric selector
 * The series carries all metrics; the selector decides what the chart plots.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import type { DashboardMetrics } from '@/types'

vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({
    data: {
      accessToken: 'test-jwt-token',
      creatorId: 'creator-1',
      user: { id: 'creator-1', email: 'alice@example.com', name: 'Alice' },
      expires: new Date().toISOString(),
    },
    status: 'authenticated',
  })),
}))

vi.mock('@/lib/api/analytics', () => ({
  analyticsKeys: {
    dashboard: (creatorId: string, range: string) => ['analytics', 'dashboard', creatorId, range],
  },
  getDashboard: vi.fn(),
}))

vi.mock('@/lib/api/abTests', () => ({
  abTestsKeys: {
    all: ['ab-tests'],
    results: (id: string) => ['ab-tests', id, 'results'],
  },
  getAbTests: vi.fn(async () => []),
  getAbTestResults: vi.fn(),
}))

vi.mock('@/lib/api/targeting', () => ({
  targetingKeys: { trends: (platform: string, category: string) => ['trends', platform, category] },
  getTrends: vi.fn(async () => []),
}))

vi.mock('@/lib/api/performanceMemory', () => ({
  performanceMemoryKeys: { detail: (creatorId: string) => ['performance-memory', creatorId] },
  getPerformanceMemory: vi.fn(async () => ({
    creator_id: 'creator-1',
    total_posts: 0,
    avg_engagement_rate: null,
    best_platform: null,
    best_hour: null,
    best_day: null,
    top_hashtags: [],
    top_captions: [],
  })),
}))

// Capture what the page passes to the chart instead of rendering recharts.
vi.mock('@/components/analytics/MetricChart', () => ({
  default: ({
    data,
    metricName,
    valueFormatter,
  }: {
    data: Array<{ date: string; value: number | null }>
    metricName: string
    valueFormatter?: (value: number) => string
  }) =>
    React.createElement('div', {
      'data-testid': 'metric-chart',
      'data-metric': metricName,
      'data-points': JSON.stringify(data),
      'data-formatted': valueFormatter ? valueFormatter(0.5) : '',
    }),
}))

import AnalyticsPage from '@/app/(app)/analytics/page'
import { getDashboard } from '@/lib/api/analytics'

function makeDashboard(): DashboardMetrics {
  return {
    views: 300,
    likes: 30,
    comments: 3,
    shares: 1,
    watch_time_seconds: 100,
    engagement_rate: 0.055,
    date_range: '30d',
    series: [
      { date: '2026-01-01', views: 100, likes: 10, comments: 1, shares: 0, engagement_rate: 0.05 },
      { date: '2026-01-02', views: 200, likes: 20, comments: 2, shares: 1, engagement_rate: 0.06 },
    ],
  }
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <AnalyticsPage />
    </QueryClientProvider>,
  )
}

function chartPoints(): Array<{ date: string; value: number | null }> {
  return JSON.parse(screen.getByTestId('metric-chart').getAttribute('data-points') ?? '[]')
}

async function waitForChartData(): Promise<void> {
  await waitFor(() => {
    expect(chartPoints()).toHaveLength(2)
  })
}

describe('Analytics chart metric selector', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getDashboard).mockResolvedValue(makeDashboard())
  })

  it('plots views by default from the full series', async () => {
    renderPage()
    await waitForChartData()

    expect(screen.getByTestId('metric-chart')).toHaveAttribute('data-metric', 'Views trend')
    expect(chartPoints()).toEqual([
      { date: '2026-01-01', value: 100 },
      { date: '2026-01-02', value: 200 },
    ])
  })

  it('switches the plotted metric when another one is selected', async () => {
    renderPage()
    await waitForChartData()

    await userEvent.click(screen.getByRole('button', { name: 'Likes' }))
    expect(screen.getByTestId('metric-chart')).toHaveAttribute('data-metric', 'Likes trend')
    expect(chartPoints()).toEqual([
      { date: '2026-01-01', value: 10 },
      { date: '2026-01-02', value: 20 },
    ])

    await userEvent.click(screen.getByRole('button', { name: 'Comments' }))
    expect(chartPoints().map((p) => p.value)).toEqual([1, 2])

    await userEvent.click(screen.getByRole('button', { name: 'Shares' }))
    expect(chartPoints().map((p) => p.value)).toEqual([0, 1])
  })

  it('formats the engagement rate as a percentage', async () => {
    renderPage()
    await waitForChartData()

    await userEvent.click(screen.getByRole('button', { name: 'Engagement rate' }))

    expect(screen.getByTestId('metric-chart')).toHaveAttribute('data-metric', 'Engagement rate trend')
    expect(chartPoints().map((p) => p.value)).toEqual([0.05, 0.06])
    expect(screen.getByTestId('metric-chart')).toHaveAttribute('data-formatted', '50.00%')
  })
})

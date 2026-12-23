'use client'

import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { BarChart3 } from 'lucide-react'
import type { DashboardSeriesPoint } from '@/types'
import { analyticsKeys, getDashboard } from '@/lib/api/analytics'
import { formatMetric } from '@/lib/validation'
import MetricCard from '@/components/analytics/MetricCard'
import { CopilotPanel } from '@/components/analytics/CopilotPanel'
import { PerformanceMemoryCard } from '@/components/analytics/PerformanceMemoryCard'
import { TrendRadarCard } from '@/components/analytics/TrendRadarCard'
import { AbTestCard } from '@/components/analytics/AbTestCard'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'

// Recharts is heavy; load the chart only when this page renders.
const MetricChart = lazy(() => import('@/components/analytics/MetricChart'))

type Range = '7d' | '30d' | '90d'
const RANGES: Range[] = ['7d', '30d', '90d']

type SeriesMetric = 'views' | 'likes' | 'comments' | 'shares' | 'engagement_rate'

const SERIES_METRICS: Array<{
  key: SeriesMetric
  label: string
  formatValue?: (value: number) => string
}> = [
  { key: 'views', label: 'Views' },
  { key: 'likes', label: 'Likes' },
  { key: 'comments', label: 'Comments' },
  { key: 'shares', label: 'Shares' },
  {
    key: 'engagement_rate',
    label: 'Engagement rate',
    formatValue: (value) => `${(value * 100).toFixed(2)}%`,
  },
]

export default function AnalyticsPage() {
  const [range, setRange] = useState<Range>('30d')
  const [metric, setMetric] = useState<SeriesMetric>('views')
  const { data: session } = useSession()
  const creatorId = session?.creatorId

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: analyticsKeys.dashboard(creatorId ?? '', range),
    queryFn: () => getDashboard(creatorId!, range),
    enabled: !!creatorId,
  })

  const activeMetric = SERIES_METRICS.find((m) => m.key === metric)!
  const chartData = (data?.series ?? []).map((point: DashboardSeriesPoint) => ({
    date: point.date,
    value: point[metric],
  }))
  const hasSeries = chartData.length > 0

  function exportCsv() {
    const series = data?.series ?? []
    if (series.length === 0) return

    const header = ['date', 'views', 'likes', 'comments', 'shares', 'engagement_rate']
    const rows = series.map((p) => [
      p.date,
      p.views ?? '',
      p.likes ?? '',
      p.comments ?? '',
      p.shares ?? '',
      p.engagement_rate ?? '',
    ])
    const csv = [header, ...rows].map((row) => row.join(',')).join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `postpilot-analytics-${range}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Analytics</h1>
          <p className="mt-1 text-sm text-gray-500">Performance across your published posts.</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
          {RANGES.map((r) => (
            <Button
              key={r}
              size="sm"
              variant={range === r ? 'default' : 'ghost'}
              onClick={() => setRange(r)}
              aria-pressed={range === r}
            >
              {r}
            </Button>
          ))}
        </div>
      </div>

      {isError && (
        <div className="flex items-center gap-3">
          <p className="text-sm text-red-600">Failed to load analytics.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20" />)
        ) : (
          <>
            <MetricCard name="Views" value={data?.views} />
            <MetricCard name="Likes" value={data?.likes} />
            <MetricCard name="Comments" value={data?.comments} />
            <MetricCard name="Shares" value={data?.shares} />
            <MetricCard name="Watch Time (s)" value={data?.watch_time_seconds} />
            <MetricCard name="Engagement Rate" value={data?.engagement_rate} />
          </>
        )}
      </div>

      <CopilotPanel rangeDays={Number(range.replace('d', ''))} />

      <PerformanceMemoryCard />

      <TrendRadarCard />

      <AbTestCard />

      {data?.by_platform && data.by_platform.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-gray-700">By platform</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.by_platform.map((p) => (
              <Card key={p.platform} className="p-4">
                <p className="mb-2 text-sm font-semibold capitalize text-gray-900">{p.platform}</p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-gray-600">
                  <dt>Views</dt>
                  <dd className="text-right font-medium text-gray-800">{formatMetric(p.views)}</dd>
                  <dt>Likes</dt>
                  <dd className="text-right font-medium text-gray-800">{formatMetric(p.likes)}</dd>
                  <dt>Comments</dt>
                  <dd className="text-right font-medium text-gray-800">
                    {formatMetric(p.comments)}
                  </dd>
                  <dt>Shares</dt>
                  <dd className="text-right font-medium text-gray-800">{formatMetric(p.shares)}</dd>
                  <dt>Engagement</dt>
                  <dd className="text-right font-medium text-gray-800">
                    {p.engagement_rate != null ? `${(p.engagement_rate * 100).toFixed(2)}%` : 'N/A'}
                  </dd>
                </dl>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {SERIES_METRICS.map((m) => (
              <Button
                key={m.key}
                size="sm"
                variant={metric === m.key ? 'default' : 'outline'}
                onClick={() => setMetric(m.key)}
                aria-pressed={metric === m.key}
              >
                {m.label}
              </Button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!hasSeries}>
            Export CSV
          </Button>
        </div>

        {!isLoading && !isError && !hasSeries ? (
          <EmptyState
            icon={BarChart3}
            title="No analytics yet"
            description="Publish a post and connect a channel to see performance here."
          />
        ) : (
          <Suspense fallback={<Skeleton className="h-[268px] rounded-lg" />}>
            <MetricChart
              data={chartData}
              metricName={`${activeMetric.label} trend`}
              valueFormatter={activeMetric.formatValue}
            />
          </Suspense>
        )}
      </section>
    </div>
  )
}

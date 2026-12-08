'use client'

import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import type { DashboardSeriesPoint } from '@/types'
import { analyticsKeys, getDashboard } from '@/lib/api/analytics'
import { formatMetric } from '@/lib/validation'
import MetricCard from '@/components/analytics/MetricCard'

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
    <div className="p-6 flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-gray-900">Analytics</h1>
        <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`rounded px-3 py-1 text-sm font-medium transition-colors ${
                range === r ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {isError && (
        <div className="flex items-center gap-3">
          <p className="text-sm text-red-600">Failed to load analytics.</p>
          <button
            onClick={() => refetch()}
            className="text-sm px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-20 rounded-lg bg-gray-100 animate-pulse" />
          ))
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

      {data?.by_platform && data.by_platform.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-gray-700">By platform</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.by_platform.map((p) => (
              <div key={p.platform} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
                <p className="mb-2 text-sm font-semibold capitalize text-gray-900">{p.platform}</p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-gray-600">
                  <dt>Views</dt>
                  <dd className="text-right font-medium text-gray-800">{formatMetric(p.views)}</dd>
                  <dt>Likes</dt>
                  <dd className="text-right font-medium text-gray-800">{formatMetric(p.likes)}</dd>
                  <dt>Comments</dt>
                  <dd className="text-right font-medium text-gray-800">{formatMetric(p.comments)}</dd>
                  <dt>Shares</dt>
                  <dd className="text-right font-medium text-gray-800">{formatMetric(p.shares)}</dd>
                  <dt>Engagement</dt>
                  <dd className="text-right font-medium text-gray-800">
                    {p.engagement_rate != null ? `${(p.engagement_rate * 100).toFixed(2)}%` : 'N/A'}
                  </dd>
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {SERIES_METRICS.map((m) => (
              <button
                key={m.key}
                onClick={() => setMetric(m.key)}
                aria-pressed={metric === m.key}
                className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                  metric === m.key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <button
            onClick={exportCsv}
            disabled={!data?.series?.length}
            className="rounded border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"
          >
            Export CSV
          </button>
        </div>

        <Suspense
          fallback={<div className="h-[268px] animate-pulse rounded-lg bg-gray-100" />}
        >
          <MetricChart
            data={chartData}
            metricName={`${activeMetric.label} trend`}
            valueFormatter={activeMetric.formatValue}
          />
        </Suspense>
      </div>
    </div>
  )
}

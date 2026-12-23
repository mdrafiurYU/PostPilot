'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, Trophy } from 'lucide-react'
import { abTestsKeys, getAbTestResults, getAbTests } from '@/lib/api/abTests'
import { formatMetric } from '@/lib/validation'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

export function AbTestCard() {
  const [selectedId, setSelectedId] = useState('')

  const testsQuery = useQuery({ queryKey: abTestsKeys.all, queryFn: getAbTests })
  const tests = testsQuery.data ?? []
  const activeId = selectedId || tests[0]?.id || ''

  const resultsQuery = useQuery({
    queryKey: abTestsKeys.results(activeId),
    queryFn: () => getAbTestResults(activeId),
    enabled: !!activeId,
    retry: false,
  })

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <BarChart3 className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">A/B tests</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Compare caption variants and see which one won.
          </p>
        </div>
      </div>

      {testsQuery.isLoading ? (
        <Skeleton className="mt-4 h-9 w-72" />
      ) : tests.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">
          No A/B tests yet. Enable &ldquo;A/B test this caption&rdquo; when composing a post.
        </p>
      ) : (
        <>
          <Select
            containerClassName="mt-4 w-full sm:w-72"
            value={activeId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label="Select an A/B test"
          >
            {tests.map((test) => (
              <option key={test.id} value={test.id}>
                {test.name}
              </option>
            ))}
          </Select>

          {resultsQuery.isLoading ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-32 rounded-xl" />
              <Skeleton className="h-32 rounded-xl" />
            </div>
          ) : resultsQuery.isError ? (
            <p className="mt-4 text-sm text-gray-500">
              No metrics have been recorded for this test yet.
            </p>
          ) : resultsQuery.data ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {resultsQuery.data.variants.map((variant) => {
                const isWinner = resultsQuery.data.winner_variant === variant.variant_label
                return (
                  <div
                    key={variant.variant_label ?? 'unknown'}
                    className={
                      isWinner
                        ? 'rounded-xl border border-green-200 bg-green-50 p-4'
                        : 'rounded-xl border border-gray-200 p-4'
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={isWinner ? 'success' : 'secondary'}>
                        Variant {variant.variant_label ?? '?'}
                      </Badge>
                      {isWinner && <Trophy className="h-4 w-4 text-green-600" />}
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-gray-600">
                      <dt>Posts</dt>
                      <dd className="text-right font-medium text-gray-800">
                        {variant.post_count}
                      </dd>
                      <dt>Views</dt>
                      <dd className="text-right font-medium text-gray-800">
                        {formatMetric(variant.views)}
                      </dd>
                      <dt>Likes</dt>
                      <dd className="text-right font-medium text-gray-800">
                        {formatMetric(variant.likes)}
                      </dd>
                      <dt>Engagement</dt>
                      <dd className="text-right font-medium text-gray-800">
                        {variant.engagement_rate != null
                          ? `${(variant.engagement_rate * 100).toFixed(1)}%`
                          : 'N/A'}
                      </dd>
                    </dl>
                  </div>
                )
              })}
            </div>
          ) : null}
        </>
      )}
    </Card>
  )
}

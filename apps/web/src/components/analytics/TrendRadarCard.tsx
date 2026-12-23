'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Flame, TrendingUp } from 'lucide-react'
import { getTrends, targetingKeys } from '@/lib/api/targeting'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import type { Platform } from '@/types'

const PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook']
const CATEGORIES = [
  'general',
  'fitness',
  'tech',
  'comedy',
  'food',
  'travel',
  'fashion',
  'education',
]

export function TrendRadarCard() {
  const [platform, setPlatform] = useState<Platform>('tiktok')
  const [category, setCategory] = useState('general')

  const { data, isLoading, isError } = useQuery({
    queryKey: targetingKeys.trends(platform, category),
    queryFn: () => getTrends(platform, category),
    throwOnError: false,
  })

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Flame className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">Trend radar</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              What&apos;s rising on each platform right now.
            </p>
          </div>
        </div>

        <div className="flex w-full gap-2 sm:w-auto">
          <Select
            containerClassName="flex-1 sm:w-36"
            value={platform}
            onChange={(e) => setPlatform(e.target.value as Platform)}
            aria-label="Trend platform"
          >
            {PLATFORMS.map((value) => (
              <option key={value} value={value}>
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </option>
            ))}
          </Select>
          <Select
            containerClassName="flex-1 sm:w-36"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Trend category"
          >
            {CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="mt-4">
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-10 rounded-lg" />
            ))}
          </div>
        ) : isError ? (
          <p className="text-sm text-red-600">Could not load trends right now.</p>
        ) : !data || data.length === 0 ? (
          <p className="text-sm text-gray-500">No trends available for this combination.</p>
        ) : (
          <ol className="divide-y divide-gray-100">
            {data.slice(0, 8).map((trend) => (
              <li key={`${trend.rank}-${trend.title}`} className="flex items-center gap-3 py-2.5">
                <span className="w-5 text-center text-xs font-bold text-gray-400">
                  {trend.rank}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-gray-800">
                  {trend.title}
                </span>
                <Badge variant="secondary" className="hidden capitalize sm:inline-flex">
                  {trend.type.replace('_', ' ')}
                </Badge>
                <span className="flex w-20 items-center gap-1.5">
                  <TrendingUp className="h-3 w-3 shrink-0 text-indigo-500" />
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                    <span
                      className="block h-full rounded-full bg-indigo-500"
                      style={{ width: `${Math.min(Math.max(trend.trend_score, 0), 100)}%` }}
                    />
                  </span>
                  <span className="w-7 text-right text-xs font-medium text-gray-500">
                    {Math.round(trend.trend_score)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  )
}

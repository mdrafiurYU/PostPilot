'use client'

import { useQuery } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { CalendarClock, Hash, Sparkles, Trophy } from 'lucide-react'
import { getPerformanceMemory, performanceMemoryKeys } from '@/lib/api/performanceMemory'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function formatHour(hour: number | null): string {
  if (hour == null) return 'Not enough data'
  return `${String(hour).padStart(2, '0')}:00 UTC`
}

export function PerformanceMemoryCard() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId

  const { data, isLoading, isError } = useQuery({
    queryKey: performanceMemoryKeys.detail(creatorId ?? ''),
    queryFn: () => getPerformanceMemory(creatorId!),
    enabled: !!creatorId,
  })

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <Sparkles className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">What works for you</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Learned from your published posts and metrics.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-20 rounded-lg" />
          ))}
        </div>
      ) : isError ? (
        <p className="mt-4 text-sm text-red-600">Could not load your performance memory.</p>
      ) : !data || data.total_posts === 0 ? (
        <p className="mt-4 text-sm text-gray-500">
          Publish a few posts to unlock personalized insights.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
              <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-gray-400">
                <Trophy className="h-3 w-3" />
                Best platform
              </p>
              <p className="mt-1 text-sm font-semibold capitalize text-gray-900">
                {data.best_platform ?? 'Not enough data'}
              </p>
            </div>
            <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
              <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-gray-400">
                <CalendarClock className="h-3 w-3" />
                Best time
              </p>
              <p className="mt-1 text-sm font-semibold text-gray-900">
                {formatHour(data.best_hour)}
                {data.best_day != null ? ` · ${WEEKDAYS[data.best_day]}` : ''}
              </p>
            </div>
            <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
              <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-gray-400">
                <Sparkles className="h-3 w-3" />
                Avg engagement
              </p>
              <p className="mt-1 text-sm font-semibold text-gray-900">
                {data.avg_engagement_rate != null
                  ? `${(data.avg_engagement_rate * 100).toFixed(1)}%`
                  : 'Not enough data'}
              </p>
            </div>
          </div>

          {data.top_hashtags.length > 0 && (
            <div>
              <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-gray-400">
                <Hash className="h-3 w-3" />
                Hashtags that worked
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {data.top_hashtags.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    #{tag}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {data.top_captions.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-gray-400">
                Winning captions
              </p>
              <ul className="mt-1.5 space-y-1">
                {data.top_captions.slice(0, 3).map((caption, index) => (
                  <li
                    key={index}
                    className="truncate rounded-md bg-gray-50 px-3 py-1.5 text-sm text-gray-700"
                  >
                    {caption}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

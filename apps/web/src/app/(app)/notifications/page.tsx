'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { Bell } from 'lucide-react'
import { getNotifications, markAllRead, notificationsKeys } from '@/lib/api/notifications'
import NotificationItem from '@/components/notifications/NotificationItem'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'

function NotificationSkeleton() {
  return (
    <div className="border-b border-gray-100 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-20" />
      </div>
      <Skeleton className="mt-2 h-4 w-3/4" />
    </div>
  )
}

export default function NotificationsPage() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: notificationsKeys.all,
    queryFn: () => getNotifications(creatorId!),
    enabled: !!creatorId,
  })

  const markAllMutation = useMutation({
    mutationFn: () => markAllRead(creatorId!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsKeys.all }),
  })

  const hasUnread = (data ?? []).some((n) => !n.read)

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Notifications</h1>
          <p className="mt-1 text-sm text-gray-500">
            Updates about your assets, posts and channels.
          </p>
        </div>
        {hasUnread && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => markAllMutation.mutate()}
            disabled={markAllMutation.isPending}
          >
            {markAllMutation.isPending ? 'Marking…' : 'Mark all as read'}
          </Button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {isLoading && (
          <>
            {Array.from({ length: 5 }).map((_, i) => (
              <NotificationSkeleton key={i} />
            ))}
          </>
        )}

        {isError && (
          <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
            <p className="text-sm text-gray-500">Failed to load notifications.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        )}

        {!isLoading && !isError && data?.length === 0 && (
          <EmptyState
            icon={Bell}
            title="No notifications yet"
            description="We'll let you know when something happens."
            className="rounded-none border-0 bg-transparent"
          />
        )}

        {!isLoading && !isError && data && data.length > 0 && (
          <ul>
            {data.map((notification) => (
              <li key={notification.id}>
                <NotificationItem notification={notification} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

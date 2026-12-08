'use client'

import Link from 'next/link'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { getNotificationLink } from '@/lib/validation'
import { markRead, notificationsKeys } from '@/lib/api/notifications'
import type { NotificationMessage } from '@/types'

function formatType(type: NotificationMessage['type']): string {
  return type
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

export default function NotificationItem({ notification }: { notification: NotificationMessage }) {
  const queryClient = useQueryClient()
  const link = getNotificationLink(notification)
  const formattedDate = new Date(notification.created_at).toLocaleString()

  const markReadMutation = useMutation({
    mutationFn: () => markRead(notification.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsKeys.all }),
  })

  function handleClick() {
    if (!notification.read) markReadMutation.mutate()
  }

  const content = (
    <div
      className={`px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-100 last:border-0 ${
        notification.read ? '' : 'bg-indigo-50/40'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500 uppercase tracking-wide">
          {!notification.read && (
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-label="Unread" />
          )}
          {formatType(notification.type)}
        </span>
        <span className="text-xs text-gray-400 whitespace-nowrap">{formattedDate}</span>
      </div>
      <p className="mt-1 text-sm text-gray-700">{notification.message}</p>
    </div>
  )

  if (link) {
    return (
      <Link href={link} className="block" onClick={handleClick}>
        {content}
      </Link>
    )
  }

  return (
    <button type="button" className="block w-full text-left" onClick={handleClick}>
      {content}
    </button>
  )
}

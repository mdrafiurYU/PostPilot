'use client'

import { useCallback, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { useWebSocket } from '@/hooks/useWebSocket'
import { useNotificationStore } from '@/store/notificationStore'
import { getNotifications, notificationsKeys } from '@/lib/api/notifications'
import type { NotificationMessage } from '@/types'

export function useNotifications() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const token = session?.accessToken

  const incrementUnread = useNotificationStore((state) => state.incrementUnread)
  const setUnreadCount = useNotificationStore((state) => state.setUnreadCount)
  const setTokenExpiredChannel = useNotificationStore((state) => state.setTokenExpiredChannel)

  const handleMessage = useCallback(
    (msg: unknown) => {
      const notification = msg as NotificationMessage
      incrementUnread()
      if (notification?.type === 'token_expired') {
        setTokenExpiredChannel(true)
      }
    },
    [incrementUnread, setTokenExpiredChannel]
  )

  const wsStatus = useWebSocket('/ws/notifications', handleMessage, token)

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: notificationsKeys.all,
    queryFn: () => getNotifications(creatorId!),
    enabled: !!creatorId,
  })

  // Seed the badge with the server-side unread count and surface channels
  // that need re-authentication before any live event arrives.
  useEffect(() => {
    setUnreadCount(notifications.filter((n) => !n.read).length)
    if (notifications.some((n) => !n.read && n.type === 'token_expired')) {
      setTokenExpiredChannel(true)
    }
  }, [notifications, setUnreadCount, setTokenExpiredChannel])

  return { notifications, isLoading, wsStatus }
}

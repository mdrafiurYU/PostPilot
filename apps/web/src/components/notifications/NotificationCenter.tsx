'use client'

import { useEffect, useRef, useState } from 'react'
import { Bell, WifiOff } from 'lucide-react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNotifications } from '@/hooks/useNotifications'
import { markAllRead, notificationsKeys } from '@/lib/api/notifications'
import { useNotificationStore } from '@/store/notificationStore'
import NotificationItem from './NotificationItem'

// ConnectivityWarning shown when WebSocket is disconnected
function ConnectivityWarning() {
  return (
    <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 border-b border-amber-200 text-amber-700 text-xs">
      <WifiOff className="w-3.5 h-3.5 flex-shrink-0" />
      <span>Real-time updates unavailable. Reconnecting…</span>
    </div>
  )
}

export default function NotificationCenter() {
  const [open, setOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const { data: session } = useSession()
  const queryClient = useQueryClient()

  const { notifications, isLoading, wsStatus } = useNotifications()
  const unreadCount = useNotificationStore((s) => s.unreadCount)
  const resetUnread = useNotificationStore((s) => s.resetUnread)

  const markAllMutation = useMutation({
    mutationFn: () => markAllRead(session!.creatorId!),
    onSuccess: () => {
      resetUnread()
      queryClient.invalidateQueries({ queryKey: notificationsKeys.all })
    },
  })

  // Reset badge when dropdown opens
  useEffect(() => {
    if (open) {
      resetUnread()
    }
  }, [open, resetUnread])

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return

    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        dropdownRef.current?.querySelector<HTMLElement>('button')?.focus()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="relative p-2 rounded-full hover:bg-gray-100 transition-colors"
        aria-label="Notifications"
        aria-expanded={open}
        aria-haspopup="true"
      >
        <Bell className="w-5 h-5 text-gray-600" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 min-w-[16px] h-4 px-0.5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-800">Notifications</h2>
            {unreadCount > 0 && session?.creatorId && (
              <button
                onClick={() => markAllMutation.mutate()}
                disabled={markAllMutation.isPending}
                className="text-xs text-indigo-600 hover:underline disabled:opacity-50"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* Connectivity warning */}
          {wsStatus === 'disconnected' && <ConnectivityWarning />}

          {/* Notification list */}
          <div className="max-h-96 overflow-y-auto">
            {isLoading ? (
              <div className="space-y-1 p-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="px-2 py-3 animate-pulse">
                    <div className="h-3 bg-gray-200 rounded w-1/3 mb-2" />
                    <div className="h-3 bg-gray-100 rounded w-full" />
                  </div>
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-8">No notifications yet.</p>
            ) : (
              notifications.map((notification) => (
                <NotificationItem key={notification.id} notification={notification} />
              ))
            )}
          </div>

          {/* Footer link to full notifications page */}
          {notifications.length > 0 && (
            <div className="px-4 py-2 border-t border-gray-100 bg-gray-50">
              <Link
                href="/notifications"
                className="text-xs text-indigo-600 hover:underline"
                onClick={() => setOpen(false)}
              >
                View all notifications
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

import { apiClient } from '@/lib/apiClient'
import {
  MarkAllReadResponseSchema,
  NotificationPreferencesSchema,
  ServiceNotificationListSchema,
  type ServiceNotification,
} from '@postpilot/contracts'
import type { NotificationMessage, NotificationType } from '@/types'

export const notificationsKeys = {
  all: ['notifications'] as const,
}

const TYPE_MAP: Record<string, NotificationType> = {
  reauth_required: 'token_expired',
}

function toNotificationMessage(n: ServiceNotification): NotificationMessage {
  const metadata = n.metadata ?? {}
  let resource_type: NotificationMessage['resource_type']
  let resource_id: string | undefined

  if (typeof metadata.approvalId === 'string') {
    resource_type = 'approval'
    resource_id = metadata.approvalId
  } else if (typeof metadata.postId === 'string') {
    resource_type = 'post'
    resource_id = metadata.postId
  } else if (typeof metadata.assetId === 'string') {
    resource_type = 'asset'
    resource_id = metadata.assetId
  } else if (typeof metadata.channelId === 'string') {
    resource_type = 'channel'
    resource_id = metadata.channelId
  }

  return {
    id: n.id,
    type: TYPE_MAP[n.type] ?? (n.type as NotificationType),
    message: n.body || n.title,
    resource_type,
    resource_id,
    created_at: typeof n.created_at === 'string' ? n.created_at : n.created_at.toISOString(),
    read: n.read,
  }
}

export async function getNotifications(creatorId: string): Promise<NotificationMessage[]> {
  const res = await apiClient.get<ServiceNotification[]>('/notifications', {
    params: { creatorId },
  })
  const notifications = ServiceNotificationListSchema.parse(res.data)
  return notifications.map(toNotificationMessage)
}

export async function markRead(id: string): Promise<void> {
  await apiClient.patch(`/notifications/${id}/read`)
}

export async function markAllRead(creatorId: string): Promise<number> {
  const res = await apiClient.patch<{ updated: number }>('/notifications/read-all', null, {
    params: { creatorId },
  })
  return MarkAllReadResponseSchema.parse(res.data).updated
}

export interface NotificationPreferences {
  creator_id: string
  in_app: boolean
  push: boolean
  email: boolean
  muted_types: string[]
}

export async function getPreferences(creatorId: string): Promise<NotificationPreferences> {
  const res = await apiClient.get<NotificationPreferences>('/notification-preferences', {
    params: { creatorId },
  })
  return NotificationPreferencesSchema.parse(res.data)
}

export async function updatePreferences(
  prefs: Omit<NotificationPreferences, 'creator_id'> & { creator_id?: string }
): Promise<NotificationPreferences> {
  const res = await apiClient.put<NotificationPreferences>('/notification-preferences', prefs)
  return NotificationPreferencesSchema.parse(res.data)
}

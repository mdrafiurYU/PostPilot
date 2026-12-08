import { apiClient } from '@/lib/apiClient'
import type { Channel, Platform } from '@/types'

export const channelsKeys = {
  all: ['channels'] as const,
}

export async function getChannels(creatorId: string): Promise<Channel[]> {
  const res = await apiClient.get<Channel[]>('/channels', { params: { creator_id: creatorId } })
  return res.data
}

export async function deleteChannel(id: string): Promise<void> {
  await apiClient.delete(`/channels/${id}`)
}

export function getAuthConnectUrl(platform: Platform, creatorId: string): string {
  const base = `${process.env.NEXT_PUBLIC_API_URL}/auth/${platform}/connect`
  return `${base}?creator_id=${encodeURIComponent(creatorId)}`
}

export async function handleOAuthCallback(
  platform: Platform,
  params: Record<string, string>
): Promise<Channel> {
  const res = await apiClient.get<{ channel: Channel }>(`/auth/${platform}/callback`, { params })
  return res.data.channel
}

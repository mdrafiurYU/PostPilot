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

/**
 * Ask the API for a platform authorization URL. The request goes through the
 * authenticated API client so the gateway can attach the creator identity.
 */
export async function startChannelConnect(platform: Platform): Promise<string> {
  const res = await apiClient.post<{ url: string }>(`/auth/${platform}/connect`)
  return res.data.url
}

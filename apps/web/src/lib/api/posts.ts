import { apiClient } from '@/lib/apiClient'
import type { Post, PostStatus } from '@/types'

export const postsKeys = {
  all: ['posts'] as const,
  detail: (id: string) => ['posts', id] as const,
}

export async function getPosts(creatorId: string, status?: PostStatus): Promise<Post[]> {
  const res = await apiClient.get<Post[]>('/posts', {
    params: { creator_id: creatorId, ...(status ? { status } : {}) },
  })
  return res.data
}

export async function getPostById(id: string): Promise<Post> {
  const res = await apiClient.get<Post>(`/posts/${id}`)
  return res.data
}

export async function createPost(data: Partial<Post> & { caption?: string }): Promise<Post> {
  const res = await apiClient.post<Post>('/posts', data)
  return res.data
}

export async function cancelPost(id: string): Promise<Post> {
  const res = await apiClient.patch<Post>(`/posts/${id}`, { action: 'cancel' })
  return res.data
}

export async function retryPost(id: string): Promise<Post> {
  const res = await apiClient.post<Post>(`/posts/${id}/retry`)
  return res.data
}

export async function reschedulePost(id: string, scheduledAt: Date): Promise<Post> {
  const res = await apiClient.patch<Post>(`/posts/${id}`, {
    action: 'reschedule',
    scheduled_at: scheduledAt.toISOString(),
  })
  return res.data
}

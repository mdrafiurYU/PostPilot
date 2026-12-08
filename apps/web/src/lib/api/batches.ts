import { apiClient } from '@/lib/apiClient'
import type { Batch } from '@/types'

export const batchesKeys = {
  detail: (id: string) => ['batches', id] as const,
}

export async function createBatch(data: {
  creator_id: string
  name: string
  post_ids: string[]
}): Promise<Batch> {
  const res = await apiClient.post<Batch>('/batches', data)
  return res.data
}

export async function getBatch(id: string): Promise<Batch> {
  const res = await apiClient.get<Batch>(`/batches/${id}`)
  return res.data
}

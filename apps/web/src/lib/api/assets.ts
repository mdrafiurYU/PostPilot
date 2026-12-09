import { apiClient } from '@/lib/apiClient'
import { AssetPageSchema, AssetSchema, CreateAssetResponseSchema } from '@postpilot/contracts'
import type { Asset, Adaptation, Clip } from '@/types'

export const assetsKeys = {
  all: ['assets'] as const,
  detail: (id: string) => ['assets', id] as const,
  adaptations: (id: string) => ['assets', id, 'adaptations'] as const,
}

export interface AssetsPage {
  assets: Asset[]
  total: number
  limit: number
  offset: number
}

export interface AssetListParams {
  limit?: number
  offset?: number
  status?: string
  mediaType?: 'video' | 'image'
  q?: string
}

export async function getAssets(
  creatorId: string,
  params?: AssetListParams
): Promise<AssetsPage> {
  const { mediaType, ...rest } = params ?? {}
  const res = await apiClient.get<AssetsPage>('/assets', {
    params: {
      creator_id: creatorId,
      ...rest,
      ...(mediaType ? { media_type: mediaType } : {}),
    },
  })
  AssetPageSchema.parse(res.data)
  return res.data
}

export async function getAssetById(id: string): Promise<Asset> {
  const res = await apiClient.get<Asset>(`/assets/${id}`)
  AssetSchema.parse(res.data)
  return res.data
}

export async function createAsset(data: {
  filename: string
  file_size_bytes: number
  creator_id: string
}): Promise<{ asset: Asset; uploadUrl: string }> {
  const res = await apiClient.post<{ asset: Asset; uploadUrl: string }>('/assets', data)
  CreateAssetResponseSchema.parse(res.data)
  return res.data
}

export async function confirmAsset(assetId: string): Promise<void> {
  await apiClient.post(`/assets/${assetId}/confirm`)
}

export async function getAdaptations(
  assetId: string
): Promise<Array<Adaptation & { url?: string }>> {
  const res = await apiClient.get<{ adaptations: Array<Adaptation & { url?: string }> }>(
    `/assets/${assetId}/adaptations`
  )
  return res.data.adaptations
}

export async function deleteAsset(id: string): Promise<void> {
  await apiClient.delete(`/assets/${id}`)
}

export interface EnrichedClip extends Clip {
  url?: string
  subtitles_url?: string
}

export async function getClips(assetId: string): Promise<EnrichedClip[]> {
  const res = await apiClient.get<{ clips: EnrichedClip[] }>(`/assets/${assetId}/clips`)
  return res.data.clips
}

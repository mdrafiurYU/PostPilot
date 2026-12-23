import { apiClient } from '@/lib/apiClient'

export interface BrandVoice {
  creator_id: string
  tone: string
  description: string | null
  banned_words: string[]
  emoji_policy: 'never' | 'sparingly' | 'freely'
  example_captions: string[]
  updated_at: string | null
}

export interface BrandVoiceInput {
  tone: string
  description: string | null
  banned_words: string[]
  emoji_policy: BrandVoice['emoji_policy']
  example_captions: string[]
}

export const brandVoiceKeys = {
  detail: (creatorId: string) => ['brand-voice', creatorId] as const,
}

export async function getBrandVoice(creatorId: string): Promise<BrandVoice> {
  const res = await apiClient.get<BrandVoice>(`/brand-voices/${creatorId}`)
  return res.data
}

export async function updateBrandVoice(
  creatorId: string,
  input: BrandVoiceInput,
): Promise<BrandVoice> {
  const res = await apiClient.put<BrandVoice>(`/brand-voices/${creatorId}`, input)
  return res.data
}

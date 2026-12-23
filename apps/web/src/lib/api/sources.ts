import { apiClient } from '@/lib/apiClient'
import type { Platform } from '@/types'

export interface SourceDraft {
  platform: Platform
  caption: string
  hashtags: string[]
}

export interface SourceResult {
  title: string
  summary: string
  drafts: SourceDraft[]
}

export async function generateSourceDrafts(input: {
  inputType: 'url' | 'text'
  value: string
}): Promise<SourceResult> {
  const { data } = await apiClient.post<SourceResult>('/sources/generate', {
    input_type: input.inputType,
    value: input.value,
  })
  return data
}

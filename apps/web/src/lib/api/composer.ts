import { apiClient } from '@/lib/apiClient'
import type { Platform } from '@/types'

export type ComposerRewriteMode =
  | 'improve'
  | 'shorten'
  | 'punchier'
  | 'professional'
  | 'hashtags'

export interface ComposerRewriteResult {
  caption: string
  model?: string
}

export async function rewriteCaption(input: {
  caption: string
  platform: Platform
  mode: ComposerRewriteMode
  instruction?: string
}): Promise<ComposerRewriteResult> {
  const { data } = await apiClient.post<ComposerRewriteResult>('/analytics/composer/rewrite', {
    caption: input.caption,
    platform: input.platform,
    mode: input.mode,
    ...(input.instruction ? { instruction: input.instruction } : {}),
  })
  return data
}

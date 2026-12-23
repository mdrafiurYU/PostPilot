import { createLogger } from '@postpilot/logger'
import { chatCompletion } from '@postpilot/ai'
const logger = createLogger('repurposing-engine')

// Caption generation module for the Repurposing Engine
// Calls the OpenRouter chat completions API to generate platform-appropriate captions for each clip.

import { randomUUID } from 'crypto'
import type { Clip, Caption, Platform } from '@postpilot/types'
import {
  getBrandVoiceByCreator,
  getCreatorIdByAssetId,
  getPerformanceMemoryByCreator,
  insertCaption,
  type BrandVoiceContext,
  type PerformanceMemoryContext,
} from './db.js'

// ─── Constants ────────────────────────────────────────────────────────────

export const PLATFORM_CHAR_LIMITS: Record<Platform, number> = {
  instagram: 2200,
  tiktok: 500,
  linkedin: 5000,
  youtube: 5000,
  facebook: 63206,
}

export const PLATFORMS: Platform[] = ['instagram', 'tiktok', 'linkedin', 'youtube', 'facebook']

// ─── Character limit enforcement ──────────────────────────────────────────

/**
 * Truncates text to the platform's character limit at a word boundary.
 * Appends "..." if truncation occurred.
 */
export function enforceCharLimit(text: string, platform: Platform): string {
  const limit = PLATFORM_CHAR_LIMITS[platform]
  if (text.length <= limit) return text

  // Truncate at word boundary — leave room for "..."
  const truncated = text.slice(0, limit - 3)
  const lastSpace = truncated.lastIndexOf(' ')
  const cutPoint = lastSpace > 0 ? lastSpace : limit - 3
  return text.slice(0, cutPoint) + '...'
}

// ─── Caption + hashtag assembly ───────────────────────────────────────────

/**
 * Appends hashtags to caption text and enforces the platform character limit
 * on the combined result.
 */
export function buildCaptionWithHashtags(
  captionText: string,
  hashtags: string[],
  platform: Platform
): string {
  if (hashtags.length === 0) return enforceCharLimit(captionText, platform)

  const hashtagString = hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')
  const combined = `${captionText}

${hashtagString}`
  return enforceCharLimit(combined, platform)
}

// ─── LLM caption generation ───────────────────────────────────────────────

export function buildBrandVoicePrompt(voice?: BrandVoiceContext | null): string {
  if (!voice) return ''

  const lines = [`Brand voice: ${voice.tone}`]
  if (voice.description) lines.push(voice.description)
  if (voice.banned_words.length > 0) {
    lines.push(`Never use these words: ${voice.banned_words.join(', ')}`)
  }
  lines.push(`Emoji policy: ${voice.emoji_policy}`)
  if (voice.example_captions.length > 0) {
    lines.push(
      `Example captions in this voice:\n${voice.example_captions
        .slice(0, 3)
        .map((caption) => `- ${caption}`)
        .join('\n')}`,
    )
  }
  return lines.join('\n')
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function buildPerformanceMemoryPrompt(
  memory?: PerformanceMemoryContext | null,
): string {
  if (!memory) return ''

  const lines: string[] = []
  if (memory.best_platform) lines.push(`Best-performing platform: ${memory.best_platform}`)
  if (memory.best_hour != null) {
    lines.push(`Best posting hour: ${String(memory.best_hour).padStart(2, '0')}:00 UTC`)
  }
  if (memory.best_day != null) lines.push(`Best posting day: ${WEEKDAYS[memory.best_day]}`)
  if (memory.avg_engagement_rate != null) {
    lines.push(`Average engagement rate: ${(memory.avg_engagement_rate * 100).toFixed(1)}%`)
  }
  if (memory.top_hashtags.length > 0) {
    lines.push(`Hashtags that worked: ${memory.top_hashtags.map((tag) => `#${tag}`).join(' ')}`)
  }
  if (memory.top_captions.length > 0) {
    lines.push(
      `Winning captions:\n${memory.top_captions
        .slice(0, 3)
        .map((caption) => `- ${caption}`)
        .join('\n')}`,
    )
  }

  return lines.length ? `Performance memory (what worked for this creator):\n${lines.join('\n')}` : ''
}

/**
 * Calls the OpenRouter chat completions API to generate a platform-appropriate caption for a clip.
 * Returns a stub caption when OPENROUTER_API_KEY is not set.
 */
export async function generateCaption(
  clip: Clip,
  platform: Platform,
  hashtags: string[],
  transcriptionText: string,
  brandVoice?: BrandVoiceContext | null,
  performanceMemory?: PerformanceMemoryContext | null
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY

  if (!apiKey) {
    logger.info(
      `[captionGeneration] OPENROUTER_API_KEY not set — returning stub caption for clip ${clip.id} on ${platform}`
    )
    const stubText = `Check out this amazing clip! Perfect for ${platform}. Duration: ${clip.duration_seconds}s.`
    return buildCaptionWithHashtags(stubText, hashtags, platform)
  }

  const charLimit = PLATFORM_CHAR_LIMITS[platform]
  const hashtagHint =
    hashtags.length > 0
      ? `Embed these hashtags naturally in the caption: ${hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}.`
      : 'Do not add hashtags.'

  const voiceGuidance = buildBrandVoicePrompt(brandVoice)
  const performanceGuidance = buildPerformanceMemoryPrompt(performanceMemory)

  const prompt = `You are a social media copywriter. Write a ${platform} caption for a video clip.

Platform: ${platform}
Character limit: ${charLimit} characters (STRICT — do not exceed)
Clip duration: ${clip.duration_seconds} seconds
Transcription excerpt: "${transcriptionText.slice(0, 500)}"
${voiceGuidance ? `\n${voiceGuidance}\n` : ''}
${performanceGuidance ? `\n${performanceGuidance}\n` : ''}
${hashtagHint}

Write only the caption text. No explanations, no quotes around the output.`

  const result = await chatCompletion([{ role: 'user', content: prompt }], {
    apiKey,
    maxTokens: Math.min(Math.ceil(charLimit / 3), 2048),
    temperature: 0.7,
    onUsage: (usage, model) =>
      logger.info({ usage, model }, '[captionGeneration] OpenRouter usage'),
    onRetry: ({ model, attempt, status }) =>
      logger.warn({ model, attempt, status }, '[captionGeneration] retrying OpenRouter request'),
  })

  // Enforce character limit as a safety net even if the model respected it
  return enforceCharLimit(result.content, platform)
}

// ─── Per-clip caption generation ──────────────────────────────────────────

/**
 * Generates one Caption per platform for the given clip, persists each via
 * db.insertCaption, and returns all persisted Caption records.
 */
export async function generateCaptionsForClip(
  clip: Clip,
  hashtags: string[],
  transcriptionText: string
): Promise<Caption[]> {
  const captions: Caption[] = []
  const creatorId = await getCreatorIdByAssetId(clip.asset_id)
  const brandVoice = creatorId ? await getBrandVoiceByCreator(creatorId) : null
  const performanceMemory = creatorId ? await getPerformanceMemoryByCreator(creatorId) : null

  for (const platform of PLATFORMS) {
    const text = await generateCaption(
      clip,
      platform,
      hashtags,
      transcriptionText,
      brandVoice,
      performanceMemory,
    )

    const caption: Caption = {
      id: randomUUID(),
      clip_id: clip.id,
      asset_id: clip.asset_id,
      platform,
      text,
      character_count: text.length,
      hashtags,
      created_at: new Date(),
    }

    const saved = await insertCaption(caption)
    captions.push(saved)
  }

  logger.info(
    `[captionGeneration] generated ${captions.length} caption(s) for clip ${clip.id}`
  )

  return captions
}

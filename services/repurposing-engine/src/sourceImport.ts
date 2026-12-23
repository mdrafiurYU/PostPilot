// Universal input: turn a URL or pasted text into platform-native drafts.

import { chatCompletion, parseJsonObject } from '@postpilot/ai'
import { createLogger } from '@postpilot/logger'
import type { Platform } from '@postpilot/types'
import { getBrandVoiceByCreator, getPerformanceMemoryByCreator } from './db.js'
import { buildBrandVoicePrompt, buildPerformanceMemoryPrompt } from './captionGeneration.js'

const logger = createLogger('repurposing-engine')

const MAX_SOURCE_CHARS = 12000
const MAX_PROMPT_CHARS = 8000
const FETCH_TIMEOUT_MS = 15_000
const PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook']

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

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return match ? stripHtml(match[1]).slice(0, 200) : ''
}

/** Reject localhost, metadata and private IP literals to limit SSRF. */
export function assertPublicUrl(raw: string): URL {
  const url = new URL(raw)
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only http(s) URLs are supported')
  }

  const host = url.hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.local') || host === 'metadata.google.internal') {
    throw new Error('That host is not allowed')
  }
  if (host.startsWith('[') || host.includes(':')) {
    throw new Error('IPv6 hosts are not supported')
  }
  if (!host.includes('.')) throw new Error('That host is not allowed')

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4) {
    const [a, b] = ipv4.slice(1).map(Number)
    const isPrivate =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    if (isPrivate) throw new Error('That host is not allowed')
  }

  return url
}

export async function fetchSourceText(url: string): Promise<{ title: string; text: string }> {
  const target = assertPublicUrl(url)
  const response = await fetch(target, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { 'User-Agent': 'PostPilotBot/0.1 (+https://postpilot.ai)' },
  })
  if (!response.ok) throw new Error(`Could not fetch the URL (${response.status})`)

  const html = await response.text()
  return {
    title: extractTitle(html),
    text: stripHtml(html).slice(0, MAX_SOURCE_CHARS),
  }
}

function normalizeDrafts(value: unknown): SourceDraft[] {
  if (!Array.isArray(value)) return []

  return value
    .flatMap((raw) => {
      if (!raw || typeof raw !== 'object') return []
      const item = raw as Record<string, unknown>
      const platform =
        typeof item.platform === 'string' && PLATFORMS.includes(item.platform as Platform)
          ? (item.platform as Platform)
          : null
      const caption = typeof item.caption === 'string' ? item.caption.trim() : ''
      const hashtags = Array.isArray(item.hashtags)
        ? item.hashtags
            .filter((tag): tag is string => typeof tag === 'string')
            .map((tag) => tag.replace(/^#/, '').trim())
            .filter(Boolean)
            .slice(0, 10)
        : []

      if (!platform || !caption) return []
      return [{ platform, caption: caption.slice(0, 2200), hashtags }]
    })
    .slice(0, 5)
}

export async function generateSourceDrafts(input: {
  title?: string
  text: string
  creatorId: string
}): Promise<SourceResult> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error('AI features are not configured')

  const [brandVoice, performanceMemory] = await Promise.all([
    getBrandVoiceByCreator(input.creatorId),
    getPerformanceMemoryByCreator(input.creatorId),
  ])
  const voiceGuidance = buildBrandVoicePrompt(brandVoice)
  const performanceGuidance = buildPerformanceMemoryPrompt(performanceMemory)

  const prompt = `Turn the source below into platform-native social posts.

Source title: ${input.title || '(untitled)'}
Source text:
${input.text.slice(0, MAX_PROMPT_CHARS)}
${voiceGuidance ? `\n${voiceGuidance}\n` : ''}
${performanceGuidance ? `\n${performanceGuidance}\n` : ''}
Rules:
- Produce one draft for each platform: tiktok, instagram, youtube, linkedin, facebook.
- Respect each platform's style and character limits.
- Include 3-8 relevant hashtags per draft (without the # in the hashtags array).
- Do not invent facts that are not in the source.
- Return JSON only: { "title": "...", "summary": "...", "drafts": [ { "platform": "tiktok", "caption": "...", "hashtags": ["..."] } ] }`

  const result = await chatCompletion(
    [
      {
        role: 'system',
        content:
          'You are PostPilot, a senior social media strategist. Return valid JSON only, with no markdown.',
      },
      { role: 'user', content: prompt },
    ],
    {
      apiKey,
      temperature: 0.5,
      maxTokens: 2200,
      onUsage: (usage, model) => logger.info({ usage, model }, '[sourceImport] OpenRouter usage'),
    },
  )

  const parsed = parseJsonObject<{ title?: unknown; summary?: unknown; drafts?: unknown }>(
    result.content,
  )
  const drafts = normalizeDrafts(parsed.drafts)
  if (drafts.length === 0) throw new Error('The model did not return any usable drafts')

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 200)
        : input.title || 'Imported content',
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 500) : '',
    drafts,
  }
}

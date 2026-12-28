import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { chatCompletion } from '@postpilot/ai'

vi.mock('@postpilot/ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@postpilot/ai')>()
  return { ...actual, chatCompletion: vi.fn() }
})

vi.mock('./db.js', () => ({
  getBrandVoiceForCreator: vi.fn(async () => null),
  getPerformanceProfile: vi.fn(async () => null),
}))

import { chatCompletion } from '@postpilot/ai'
import { getBrandVoiceForCreator, getPerformanceProfile } from './db.js'
import {
  buildRewritePrompt,
  findBannedWord,
  PLATFORM_CAPTION_LIMITS,
  rewriteComposerCaption,
  validateRewriteCaption,
} from './composerRewrite.js'

const BRAND_VOICE = {
  tone: 'friendly',
  description: 'Warm and concise.',
  banned_words: ['game changer', 'synergy'],
  emoji_policy: 'sparingly',
  example_captions: ['Quick tip for creators', 'Behind the scenes today'],
}

const PERFORMANCE = {
  creator_id: 'creator-1',
  total_posts: 12,
  avg_engagement_rate: 0.05,
  best_platform: 'instagram',
  best_hour: 14,
  best_day: 2,
  top_hashtags: ['#creator', '#ai'],
  top_captions: ['Top caption one', 'Top caption two'],
}

describe('buildRewritePrompt', () => {
  it('includes the platform limit, mode, brand voice and performance memory', () => {
    const prompt = buildRewritePrompt({
      caption: 'Check out my new video',
      platform: 'linkedin',
      mode: 'professional',
      instruction: 'Mention the launch date',
      brandVoice: BRAND_VOICE,
      performance: PERFORMANCE,
    })

    expect(prompt).toContain('Platform: linkedin')
    expect(prompt).toContain(`Character limit: ${PLATFORM_CAPTION_LIMITS.linkedin}`)
    expect(prompt).toContain('Rewrite mode: professional')
    expect(prompt).toContain('Mention the launch date')
    expect(prompt).toContain('Check out my new video')
    expect(prompt).toContain('Tone: friendly')
    expect(prompt).toContain('Warm and concise.')
    expect(prompt).toContain('game changer, synergy')
    expect(prompt).toContain('Emoji policy: sparingly')
    expect(prompt).toContain('Quick tip for creators')
    expect(prompt).toContain('Best platform: instagram')
    expect(prompt).toContain('#creator, #ai')
    expect(prompt).toContain('Top caption one')
  })

  it('uses neutral fallbacks when brand voice and performance history are missing', () => {
    const prompt = buildRewritePrompt({
      caption: 'Draft caption',
      platform: 'tiktok',
      mode: 'improve',
      brandVoice: null,
      performance: null,
    })

    expect(prompt).toContain('No brand voice configured.')
    expect(prompt).toContain('No performance history yet.')
    expect(prompt).not.toContain('Extra instruction')
  })
})

describe('findBannedWord', () => {
  it('matches whole words and phrases case-insensitively', () => {
    expect(findBannedWord('This is a Game Changer for teams', ['game changer'])).toBe(
      'game changer',
    )
    expect(findBannedWord('No synergy here', ['synergy'])).toBe('synergy')
  })

  it('ignores partial word matches', () => {
    expect(findBannedWord('Synergistic workflows', ['synergy'])).toBeNull()
  })
})

describe('validateRewriteCaption', () => {
  it('trims and returns the caption', () => {
    expect(validateRewriteCaption({ caption: '  Polished caption  ' }, { limit: 100 })).toBe(
      'Polished caption',
    )
  })

  it('rejects missing or empty captions', () => {
    expect(() => validateRewriteCaption({}, { limit: 100 })).toThrow(/missing a caption/i)
    expect(() => validateRewriteCaption({ caption: '   ' }, { limit: 100 })).toThrow(
      /missing a caption/i,
    )
  })

  it('rejects captions over the platform limit', () => {
    expect(() =>
      validateRewriteCaption({ caption: 'x'.repeat(101) }, { limit: 100 }),
    ).toThrow(/exceeds the platform limit/i)
  })

  it('rejects captions that use a banned word', () => {
    expect(() =>
      validateRewriteCaption(
        { caption: 'A true game changer' },
        { limit: 100, bannedWords: ['game changer'] },
      ),
    ).toThrow(/banned word/i)
  })
})

describe('rewriteComposerCaption', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getBrandVoiceForCreator).mockResolvedValue(null)
    vi.mocked(getPerformanceProfile).mockResolvedValue(null)
  })

  it('rewrites a caption using the model response and returns metadata', async () => {
    vi.mocked(getBrandVoiceForCreator).mockResolvedValue(BRAND_VOICE)
    vi.mocked(getPerformanceProfile).mockResolvedValue(PERFORMANCE)
    vi.mocked(chatCompletion).mockResolvedValue({
      content: '```json\n{"caption":"  Fresh caption  "}\n```',
      model: 'test/model',
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    })

    const result = await rewriteComposerCaption({
      creatorId: 'creator-1',
      caption: 'Original caption',
      platform: 'instagram',
      mode: 'punchier',
    })

    expect(result).toEqual({
      caption: 'Fresh caption',
      model: 'test/model',
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    })

    const [messages, options] = vi.mocked(chatCompletion).mock.calls[0]
    expect(messages[0].role).toBe('system')
    expect(messages[1].content).toContain('Original caption')
    expect(messages[1].content).toContain('Rewrite mode: punchier')
    expect(messages[1].content).toContain('Tone: friendly')
    expect(options?.temperature).toBe(0.6)
  })

  it('defaults to the improve mode', async () => {
    vi.mocked(chatCompletion).mockResolvedValue({
      content: JSON.stringify({ caption: 'Polished' }),
      model: 'test/model',
    })

    const result = await rewriteComposerCaption({
      creatorId: 'creator-1',
      caption: 'Draft',
      platform: 'tiktok',
    })

    expect(result.caption).toBe('Polished')
    const [messages] = vi.mocked(chatCompletion).mock.calls[0]
    expect(messages[1].content).toContain('Rewrite mode: improve')
  })

  it('throws when the model caption exceeds the platform limit', async () => {
    vi.mocked(chatCompletion).mockResolvedValue({
      content: JSON.stringify({ caption: 'x'.repeat(PLATFORM_CAPTION_LIMITS.tiktok + 1) }),
      model: 'test/model',
    })

    await expect(
      rewriteComposerCaption({
        creatorId: 'creator-1',
        caption: 'Draft',
        platform: 'tiktok',
      }),
    ).rejects.toThrow(/exceeds the platform limit/i)
  })

  it('throws when the model uses a banned word from the brand voice', async () => {
    vi.mocked(getBrandVoiceForCreator).mockResolvedValue(BRAND_VOICE)
    vi.mocked(chatCompletion).mockResolvedValue({
      content: JSON.stringify({ caption: 'What a game changer' }),
      model: 'test/model',
    })

    await expect(
      rewriteComposerCaption({
        creatorId: 'creator-1',
        caption: 'Draft',
        platform: 'tiktok',
      }),
    ).rejects.toThrow(/banned word/i)
  })
})

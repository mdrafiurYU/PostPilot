import { describe, expect, it } from 'vitest'
import { buildPerformanceProfile } from './performanceMemory.js'
import type { PerformanceRow } from './db.js'

const ROWS: PerformanceRow[] = [
  {
    post_id: 'p1',
    occurred_at: new Date('2026-01-05T14:00:00Z'),
    platform: 'tiktok',
    views: 1000,
    engagement_rate: 0.1,
    caption_text: 'Caption A',
    hashtags: ['ai', 'creator'],
  },
  {
    post_id: 'p2',
    occurred_at: new Date('2026-01-05T14:00:00Z'),
    platform: 'youtube',
    views: 200,
    engagement_rate: 0.02,
    caption_text: 'Caption B',
    hashtags: ['ai'],
  },
  {
    post_id: 'p3',
    occurred_at: new Date('2026-01-06T09:00:00Z'),
    platform: 'tiktok',
    views: 500,
    engagement_rate: 0.05,
    caption_text: 'Caption A',
    hashtags: ['tips'],
  },
]

describe('buildPerformanceProfile', () => {
  it('handles a creator with no history', () => {
    const profile = buildPerformanceProfile('creator-1', [])

    expect(profile.total_posts).toBe(0)
    expect(profile.avg_engagement_rate).toBeNull()
    expect(profile.best_platform).toBeNull()
    expect(profile.best_hour).toBeNull()
    expect(profile.best_day).toBeNull()
    expect(profile.top_hashtags).toEqual([])
    expect(profile.top_captions).toEqual([])
  })

  it('learns the best platform, hour, day, hashtags and captions', () => {
    const profile = buildPerformanceProfile('creator-1', ROWS)

    expect(profile.total_posts).toBe(3)
    expect(profile.avg_engagement_rate).toBeCloseTo(0.0566, 3)
    expect(profile.best_platform).toBe('tiktok')
    expect(profile.best_hour).toBe(14)
    expect(profile.best_day).toBe(1) // Monday
    expect(profile.top_hashtags.slice(0, 2)).toEqual(['ai', 'creator'])
    expect(profile.top_captions).toEqual(['Caption A', 'Caption B'])
  })
})

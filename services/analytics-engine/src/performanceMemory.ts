// Performance memory — turn a creator's post outcomes into a compact profile
// that can personalize captions, ranking and the copilot.

import {
  getPerformanceProfile,
  getPerformanceRows,
  upsertPerformanceProfile,
  type PerformanceProfile,
  type PerformanceRow,
} from './db.js'

export const PERFORMANCE_MEMORY_TTL_MS = 5 * 60 * 1000

function average(values: number[]): number | null {
  return values.length ? values.reduce((acc, value) => acc + value, 0) / values.length : null
}

function bestKey(counts: Map<string, number>): string | null {
  let best: string | null = null
  let bestValue = -1
  for (const [key, value] of counts) {
    if (value > bestValue) {
      best = key
      bestValue = value
    }
  }
  return best
}

function bestBucket(buckets: Map<number, number[]>): number | null {
  let best: number | null = null
  let bestScore = -1
  for (const [bucket, values] of buckets) {
    const score = average(values) ?? 0
    if (score > bestScore) {
      best = bucket
      bestScore = score
    }
  }
  return best
}

export function buildPerformanceProfile(
  creatorId: string,
  rows: PerformanceRow[],
): PerformanceProfile {
  const postIds = new Set(rows.map((row) => row.post_id))
  const engagementValues = rows
    .map((row) => row.engagement_rate)
    .filter((value): value is number => value != null)

  const platformEngagement = new Map<string, number[]>()
  const platformCounts = new Map<string, number>()
  const hourScores = new Map<number, number[]>()
  const dayScores = new Map<number, number[]>()
  const hashtagCounts = new Map<string, number>()
  const captionScores = new Map<string, number>()

  for (const row of rows) {
    if (row.platform) {
      platformCounts.set(row.platform, (platformCounts.get(row.platform) ?? 0) + 1)
      if (row.engagement_rate != null) {
        platformEngagement.set(row.platform, [
          ...(platformEngagement.get(row.platform) ?? []),
          row.engagement_rate,
        ])
      }
    }

    if (row.occurred_at) {
      const date = new Date(row.occurred_at)
      if (!Number.isNaN(date.getTime())) {
        const score = row.engagement_rate ?? 0
        const hour = date.getUTCHours()
        const day = date.getUTCDay()
        hourScores.set(hour, [...(hourScores.get(hour) ?? []), score])
        dayScores.set(day, [...(dayScores.get(day) ?? []), score])
      }
    }

    for (const hashtag of row.hashtags ?? []) {
      const normalized = hashtag.replace(/^#/, '').trim().toLowerCase()
      if (normalized) {
        hashtagCounts.set(normalized, (hashtagCounts.get(normalized) ?? 0) + 1)
      }
    }

    if (row.caption_text && row.engagement_rate != null) {
      const caption = row.caption_text.trim()
      if (caption) {
        captionScores.set(caption, Math.max(captionScores.get(caption) ?? 0, row.engagement_rate))
      }
    }
  }

  const platformAverages = new Map<string, number>()
  for (const [platform, values] of platformEngagement) {
    const value = average(values)
    if (value != null) platformAverages.set(platform, value)
  }

  return {
    creator_id: creatorId,
    total_posts: postIds.size,
    avg_engagement_rate: average(engagementValues),
    best_platform: bestKey(platformAverages) ?? bestKey(platformCounts),
    best_hour: bestBucket(hourScores),
    best_day: bestBucket(dayScores),
    top_hashtags: [...hashtagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag]) => tag),
    top_captions: [...captionScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([caption]) => caption),
  }
}

export async function refreshPerformanceMemory(
  creatorId: string,
): Promise<PerformanceProfile> {
  const rows = await getPerformanceRows(creatorId)
  const profile = buildPerformanceProfile(creatorId, rows)
  await upsertPerformanceProfile(profile)
  return profile
}

export async function getOrRefreshPerformanceMemory(
  creatorId: string,
): Promise<PerformanceProfile> {
  const existing = await getPerformanceProfile(creatorId)
  if (
    existing?.updated_at &&
    Date.now() - new Date(existing.updated_at).getTime() < PERFORMANCE_MEMORY_TTL_MS
  ) {
    return existing
  }
  return refreshPerformanceMemory(creatorId)
}

export async function getPerformanceMemory(
  creatorId: string,
): Promise<PerformanceProfile | null> {
  return getPerformanceProfile(creatorId)
}

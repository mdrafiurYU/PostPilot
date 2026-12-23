// Analytics copilot tools. Read tools are executed immediately; write tools
// are always gated behind the approval interrupt in copilot.ts.

import {
  getChannelById,
  getChannelsByCreator,
  getInsightByPostId,
  getMetricsByCreatorAndRange,
  getMetricsByPostId,
  getMetricsByPostIds,
  getPostById,
  getPublishedPostsByCreator,
} from './db.js'
import type { PostMetrics } from '@postpilot/types'
import type { ToolDefinition } from '@postpilot/ai'
import { getPerformanceMemory } from './performanceMemory.js'

const VALID_RANGES = [7, 30, 90]
const DEFAULT_RANGE_DAYS = 30
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000

export function asRangeDays(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return VALID_RANGES.includes(parsed) ? parsed : DEFAULT_RANGE_DAYS
}

function asLimit(value: unknown, fallback: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  return Math.min(Math.floor(parsed), max)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function sinceDays(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000)
}

function sumOf(values: Array<number | undefined>): number | null {
  const present = values.filter((value): value is number => value != null)
  return present.length ? present.reduce((acc, value) => acc + value, 0) : null
}

function avgOf(values: Array<number | undefined>): number | null {
  const present = values.filter((value): value is number => value != null)
  return present.length ? present.reduce((acc, value) => acc + value, 0) / present.length : null
}

function groupByPlatform(metrics: PostMetrics[]) {
  const groups = new Map<string, PostMetrics[]>()
  for (const metric of metrics) {
    const key = metric.platform ?? 'unknown'
    groups.set(key, [...(groups.get(key) ?? []), metric])
  }
  return [...groups.entries()].map(([platform, items]) => ({
    platform,
    post_count: items.length,
    views: sumOf(items.map((item) => item.views)),
    likes: sumOf(items.map((item) => item.likes)),
    comments: sumOf(items.map((item) => item.comments)),
    shares: sumOf(items.map((item) => item.shares)),
    engagement_rate: avgOf(items.map((item) => item.engagement_rate)),
  }))
}

async function dashboardSummary(creatorId: string, rangeDays: number) {
  const since = sinceDays(rangeDays)
  const [posts, metrics] = await Promise.all([
    getPublishedPostsByCreator(creatorId, since),
    getMetricsByCreatorAndRange(creatorId, since),
  ])

  return {
    range_days: rangeDays,
    post_count: posts.length,
    metrics_count: metrics.length,
    totals: {
      views: sumOf(metrics.map((metric) => metric.views)),
      likes: sumOf(metrics.map((metric) => metric.likes)),
      comments: sumOf(metrics.map((metric) => metric.comments)),
      shares: sumOf(metrics.map((metric) => metric.shares)),
      watch_time_seconds: sumOf(metrics.map((metric) => metric.watch_time_seconds)),
      avg_engagement_rate: avgOf(metrics.map((metric) => metric.engagement_rate)),
    },
    by_platform: groupByPlatform(metrics),
  }
}

async function listRecentPosts(creatorId: string, rangeDays: number, limit: number) {
  const posts = await getPublishedPostsByCreator(creatorId, sinceDays(rangeDays))
  const selected = posts.slice(0, limit)
  const metrics = await getMetricsByPostIds(selected.map((post) => post.id))
  const byPost = new Map(metrics.map((metric) => [metric.post_id, metric]))

  return selected.map((post) => {
    const metric = byPost.get(post.id)
    return {
      post_id: post.id,
      channel_id: post.channel_id,
      status: post.status,
      published_at: post.published_at ?? null,
      views: metric?.views ?? null,
      likes: metric?.likes ?? null,
      comments: metric?.comments ?? null,
      shares: metric?.shares ?? null,
      engagement_rate: metric?.engagement_rate ?? null,
    }
  })
}

async function getScopedPost(postId: string, creatorId: string) {
  const post = await getPostById(postId)
  if (!post || post.creator_id !== creatorId) return null
  return post
}

export type ReadToolExecutor = (
  name: string,
  args: Record<string, unknown>,
  creatorId: string,
) => Promise<unknown>

export const READ_TOOLS: Record<string, ToolDefinition> = {
  get_dashboard_summary: {
    name: 'get_dashboard_summary',
    description:
      'Get aggregated views, likes, comments, shares, watch time and engagement for the creator over a time range, plus a per-platform breakdown.',
    parameters: {
      type: 'object',
      properties: {
        range_days: {
          type: 'number',
          enum: VALID_RANGES,
          description: 'Time range in days. Defaults to 30.',
        },
      },
    },
  },

  list_recent_posts: {
    name: 'list_recent_posts',
    description:
      'List the creator’s most recently published posts with their metrics. Use this to find post ids for follow-up questions.',
    parameters: {
      type: 'object',
      properties: {
        range_days: { type: 'number', enum: VALID_RANGES, description: 'Time range in days.' },
        limit: { type: 'number', description: 'Maximum posts to return (default 10, max 25).' },
      },
    },
  },

  get_post_metrics: {
    name: 'get_post_metrics',
    description: 'Get the stored metrics for one of the creator’s posts by post id.',
    parameters: {
      type: 'object',
      properties: { post_id: { type: 'string', description: 'The post id.' } },
      required: ['post_id'],
    },
  },

  get_post_insight: {
    name: 'get_post_insight',
    description:
      'Get the AI-generated performance insight (factors and recommendation) for one of the creator’s posts.',
    parameters: {
      type: 'object',
      properties: { post_id: { type: 'string', description: 'The post id.' } },
      required: ['post_id'],
    },
  },

  get_top_performing_posts: {
    name: 'get_top_performing_posts',
    description:
      'Rank the creator’s published posts from the last year by engagement rate (or views) and return the best ones.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'How many posts to return (default 5, max 10).' },
      },
    },
  },

  list_channels: {
    name: 'list_channels',
    description:
      'List the creator’s connected channels with platform, username, status and token expiry.',
    parameters: { type: 'object', properties: {} },
  },

  get_performance_memory: {
    name: 'get_performance_memory',
    description:
      'Get the creator’s learned performance profile: best platform, best hour/day, average engagement, top hashtags and winning captions.',
    parameters: { type: 'object', properties: {} },
  },
}

export const executeReadTool: ReadToolExecutor = async (name, args, creatorId) => {
  switch (name) {
    case 'get_dashboard_summary':
      return dashboardSummary(creatorId, asRangeDays(args.range_days))

    case 'list_recent_posts':
      return listRecentPosts(creatorId, asRangeDays(args.range_days), asLimit(args.limit, 10, 25))

    case 'get_post_metrics': {
      const postId = asString(args.post_id)
      if (!postId) return { error: 'post_id is required.' }
      if (!(await getScopedPost(postId, creatorId))) {
        return { error: 'Post not found for this creator.' }
      }
      const metrics = await getMetricsByPostId(postId)
      return metrics ?? { error: 'No metrics are available for this post yet.' }
    }

    case 'get_post_insight': {
      const postId = asString(args.post_id)
      if (!postId) return { error: 'post_id is required.' }
      if (!(await getScopedPost(postId, creatorId))) {
        return { error: 'Post not found for this creator.' }
      }
      const insight = await getInsightByPostId(postId)
      if (!insight) return { error: 'No insight has been generated for this post yet.' }
      return {
        post_id: postId,
        factors: insight.factors,
        recommendation: insight.recommendation ?? null,
      }
    }

    case 'get_top_performing_posts': {
      const limit = asLimit(args.limit, 5, 10)
      const posts = await getPublishedPostsByCreator(creatorId, new Date(Date.now() - ONE_YEAR_MS))
      const metrics = await getMetricsByPostIds(posts.map((post) => post.id))
      const byPost = new Map(metrics.map((metric) => [metric.post_id, metric]))

      return posts
        .map((post) => {
          const metric = byPost.get(post.id)
          return {
            post_id: post.id,
            channel_id: post.channel_id,
            published_at: post.published_at ?? null,
            views: metric?.views ?? null,
            engagement_rate: metric?.engagement_rate ?? null,
          }
        })
        .sort(
          (a, b) =>
            (b.engagement_rate ?? 0) - (a.engagement_rate ?? 0) || (b.views ?? 0) - (a.views ?? 0),
        )
        .slice(0, limit)
    }

    case 'list_channels': {
      const channels = await getChannelsByCreator(creatorId)
      return channels.map((channel) => ({
        channel_id: channel.id,
        platform: channel.platform,
        username: channel.platform_username,
        status: channel.status,
        token_expires_at: channel.token_expires_at ?? null,
      }))
    }

    case 'get_performance_memory': {
      const profile = await getPerformanceMemory(creatorId)
      return profile ?? { error: 'No performance history has been recorded yet.' }
    }

    default:
      return { error: `Unknown tool: ${name}` }
  }
}

// ─── Write tools (approval required) ────────────────────────────────────────

export interface WriteTool extends ToolDefinition {
  summarize: (args: Record<string, unknown>) => string
}

export const WRITE_TOOLS: Record<string, WriteTool> = {
  schedule_post: {
    name: 'schedule_post',
    description:
      'Schedule a new post on one of the creator’s channels. Requires explicit user approval before it runs.',
    parameters: {
      type: 'object',
      properties: {
        channel_id: { type: 'string', description: 'Target channel id from list_channels.' },
        caption: { type: 'string', description: 'The final caption text.' },
        scheduled_at: {
          type: 'string',
          description: 'Future ISO 8601 timestamp, in the user’s timezone.',
        },
        asset_id: { type: 'string', description: 'Optional asset id to attach.' },
      },
      required: ['channel_id', 'caption', 'scheduled_at'],
    },
    summarize: (args) =>
      `schedule a post on channel ${asString(args.channel_id) ?? '(unknown)'} for ${asString(args.scheduled_at) ?? '(unknown time)'}`,
  },
  cancel_post: {
    name: 'cancel_post',
    description: 'Cancel one of the creator’s scheduled posts. Requires explicit user approval.',
    parameters: {
      type: 'object',
      properties: { post_id: { type: 'string', description: 'The post id to cancel.' } },
      required: ['post_id'],
    },
    summarize: (args) => `cancel post ${asString(args.post_id) ?? '(unknown)'}`,
  },
  retry_post: {
    name: 'retry_post',
    description: 'Retry publishing one of the creator’s failed posts. Requires explicit user approval.',
    parameters: {
      type: 'object',
      properties: { post_id: { type: 'string', description: 'The post id to retry.' } },
      required: ['post_id'],
    },
    summarize: (args) => `retry post ${asString(args.post_id) ?? '(unknown)'}`,
  },
}

export function getToolDefinitions(): ToolDefinition[] {
  return [...Object.values(READ_TOOLS), ...Object.values(WRITE_TOOLS)]
}

export function isWriteTool(name: string): boolean {
  return name in WRITE_TOOLS
}

export function summarizeWrite(name: string, args: Record<string, unknown>): string {
  return WRITE_TOOLS[name]?.summarize(args) ?? name.replace(/_/g, ' ')
}

async function callGateway(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: Record<string, unknown> | undefined,
  authorization: string,
): Promise<unknown> {
  const baseUrl = process.env.API_GATEWAY_URL
  if (!baseUrl) throw new Error('API_GATEWAY_URL is not configured')
  if (!authorization) throw new Error('Missing user authorization for this action')

  const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: authorization,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  })

  const text = await response.text()
  if (!response.ok) {
    throw new Error(`Action failed (${response.status}): ${text.slice(0, 300)}`)
  }
  return text ? JSON.parse(text) : null
}

export type WriteToolExecutor = (
  name: string,
  args: Record<string, unknown>,
  context: { creatorId: string; authorization: string },
) => Promise<unknown>

export const executeWriteTool: WriteToolExecutor = async (name, args, context) => {
  switch (name) {
    case 'schedule_post': {
      const channelId = asString(args.channel_id)
      const caption = asString(args.caption)
      const scheduledAt = asString(args.scheduled_at)
      if (!channelId || !caption || !scheduledAt) {
        throw new Error('channel_id, caption and scheduled_at are required.')
      }
      const scheduled = new Date(scheduledAt)
      if (Number.isNaN(scheduled.getTime()) || scheduled <= new Date()) {
        throw new Error('scheduled_at must be a future ISO timestamp.')
      }
      const channel = await getChannelById(channelId)
      if (!channel || channel.creator_id !== context.creatorId) {
        throw new Error('Channel not found for this creator.')
      }
      return callGateway(
        '/posts',
        'POST',
        {
          creator_id: context.creatorId,
          channel_id: channelId,
          caption,
          scheduled_at: scheduled.toISOString(),
          ...(asString(args.asset_id) ? { asset_id: asString(args.asset_id) } : {}),
        },
        context.authorization,
      )
    }

    case 'cancel_post': {
      const postId = asString(args.post_id)
      if (!postId) throw new Error('post_id is required.')
      if (!(await getScopedPost(postId, context.creatorId))) {
        throw new Error('Post not found for this creator.')
      }
      return callGateway(`/posts/${postId}`, 'PATCH', { action: 'cancel' }, context.authorization)
    }

    case 'retry_post': {
      const postId = asString(args.post_id)
      if (!postId) throw new Error('post_id is required.')
      if (!(await getScopedPost(postId, context.creatorId))) {
        throw new Error('Post not found for this creator.')
      }
      return callGateway(`/posts/${postId}/retry`, 'POST', undefined, context.authorization)
    }

    default:
      throw new Error(`Unknown write tool: ${name}`)
  }
}

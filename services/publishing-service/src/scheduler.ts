// Scheduler loop — polls for due posts and dispatches them to platform adapters.
// Also handles retry logic with exponential backoff.

import type { Post, Channel } from '@postpilot/types'
import type { TargetingReadyEvent } from '@postpilot/events'
import {
  claimScheduledPostsDue,
  requeueStalePublishing,
  getPostById,
  updatePostStatus,
  updatePostScheduledAt,
  getChannelById,
  updateChannelStatus,
  cancelPostsByChannel,
  incrementChannelPostCount,
} from './db.js'
import {
  getPlatformAdapter,
  type PlatformAdapter,
  type OAuthTokens,
  PlatformApiError,
} from './platformAdapters.js'
import { getTokens } from './vault.js'
import { publishEvent } from './messageBus.js'
import { broadcastBatchStatusUpdate } from './batchBroadcast.js'
import { createLogger } from '@postpilot/logger'

const logger = createLogger('publishing-service')

// ─── Retry delays (ms) ─────────────────────────────────────────────────────

export const RETRY_DELAYS_MS = [30_000, 60_000, 120_000]
const MAX_RETRIES = 3

// ─── Retry / error handling ────────────────────────────────────────────────

export async function handlePublishError(
  post: Post,
  channel: Channel,
  error: PlatformApiError,
  adapter: PlatformAdapter,
  tokens: OAuthTokens,
): Promise<void> {
  const { statusCode } = error

  if (statusCode === 400) {
    // Bad request — fail immediately, no retry
    await updatePostStatus(post.id, 'failed', { last_error: error.message })
    if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'failed')
    await publishEvent({
      eventId: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      type: 'post.failed',
      payload: {
        postId: post.id,
        channelId: post.channel_id,
        error: error.message,
        retryCount: post.retry_count,
      },
    })
    logger.info(` post ${post.id} failed (400): ${error.message}`)
    return
  }

  if (statusCode === 429) {
    // Rate limited — schedule a durable retry after the Retry-After window.
    // This is not a failure: retry_count is not incremented.
    const backoffMs = (error.retryAfterSeconds ?? 60) * 1000
    logger.info(` post ${post.id} rate-limited (429), retrying in ${backoffMs}ms`)
    await updatePostStatus(post.id, 'scheduled', {
      last_error: error.message,
      next_retry_at: new Date(Date.now() + backoffMs),
    })
    return
  }

  if (statusCode === 401 || statusCode === 403) {
    // Auth error — try to refresh token
    logger.info(` post ${post.id} auth error (${statusCode}), refreshing token`)
    try {
      const newTokens = await adapter.refreshToken(channel, tokens.refresh_token)
      // Retry once with new tokens
      const result = await adapter.publishPost(post, channel, newTokens)
      await updatePostStatus(post.id, 'published', {
        published_at: result.publishedAt,
        platform_post_id: result.platformPostId,
      })
      await incrementChannelPostCount(post.channel_id)
      if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'published')
      await publishEvent({
        eventId: crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        type: 'post.published',
        payload: {
          postId: post.id,
          channelId: post.channel_id,
          publishedAt: result.publishedAt.toISOString(),
          platformPostId: result.platformPostId,
        },
      })
    } catch (_refreshErr) {
      // Refresh failed — mark channel as token_expired, cancel posts, emit event
      logger.info(` token refresh failed for channel ${channel.id}`)
      await updateChannelStatus(channel.id, 'token_expired')
      await cancelPostsByChannel(channel.id)
      await publishEvent({
        eventId: crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        type: 'channel.token_expired',
        payload: {
          channelId: channel.id,
          creatorId: channel.creator_id,
          platform: channel.platform,
        },
      })
    }
    return
  }

  // 5xx — schedule a durable retry with exponential backoff
  if (statusCode >= 500) {
    const newRetryCount = post.retry_count + 1

    if (newRetryCount >= MAX_RETRIES) {
      // Exhausted retries — mark as failed
      await updatePostStatus(post.id, 'failed', {
        retry_count: newRetryCount,
        last_error: error.message,
      })
      if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'failed')
      await publishEvent({
        eventId: crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        type: 'post.failed',
        payload: {
          postId: post.id,
          channelId: post.channel_id,
          error: error.message,
          retryCount: newRetryCount,
        },
      })
      logger.info(` post ${post.id} failed after ${newRetryCount} retries`)
      return
    }

    // Persist the retry so it survives a process restart; the scheduler
    // re-claims the post once next_retry_at has passed.
    const delayMs =
      RETRY_DELAYS_MS[newRetryCount - 1] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]
    await updatePostStatus(post.id, 'scheduled', {
      retry_count: newRetryCount,
      last_error: error.message,
      next_retry_at: new Date(Date.now() + delayMs),
    })
    logger.info(` post ${post.id} will retry ${newRetryCount}/${MAX_RETRIES} in ${delayMs}ms`)
    return
  }

  // Unknown error — mark as failed
  await updatePostStatus(post.id, 'failed', { last_error: error.message })
  if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'failed')
}

// ─── Dispatch a single post ────────────────────────────────────────────────

async function dispatchPost(post: Post): Promise<void> {
  // The post was already atomically claimed (status = 'publishing') by
  // claimScheduledPostsDue; just broadcast the transition for batch clients.
  if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'publishing')

  const channel = await getChannelById(post.channel_id)
  if (!channel) {
    logger.error(
      { err: new Error('Channel not found') },
      ` channel not found for post ${post.id}: ${post.channel_id}`,
    )
    await updatePostStatus(post.id, 'failed', { last_error: 'Channel not found' })
    if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'failed')
    return
  }

  // Get tokens from vault (stub returns mock tokens)
  const tokens = await getTokens(channel.token_vault_key)
  const adapter = getPlatformAdapter(channel.platform)

  try {
    const result = await adapter.publishPost(post, channel, tokens)
    await updatePostStatus(post.id, 'published', {
      published_at: result.publishedAt,
      platform_post_id: result.platformPostId,
    })
    await incrementChannelPostCount(post.channel_id)
    if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'published')
    await publishEvent({
      eventId: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      type: 'post.published',
      payload: {
        postId: post.id,
        channelId: post.channel_id,
        publishedAt: result.publishedAt.toISOString(),
        platformPostId: result.platformPostId,
      },
    })
    logger.info(` post ${post.id} published successfully`)
  } catch (err) {
    if (err instanceof PlatformApiError) {
      await handlePublishError(post, channel, err, adapter, tokens)
    } else {
      const errMsg = err instanceof Error ? err.message : String(err)
      logger.error(
        { err: err instanceof Error ? err : new Error(errMsg) },
        ` unexpected error publishing post ${post.id}`,
      )
      await updatePostStatus(post.id, 'failed', { last_error: errMsg })
      if (post.batch_id) await broadcastBatchStatusUpdate(post.batch_id, post.id, 'failed')
    }
  }
}

// ─── Auto-reschedule from targeting recommendations ────────────────────────

/**
 * Consumes `targeting.ready` events: when the targeting engine recommends
 * time slots for a post, move a draft/scheduled post to the highest-scoring
 * slot. Published, cancelled or failed posts are left untouched.
 */
export async function handleTargetingReady(event: TargetingReadyEvent): Promise<void> {
  const { postId, timingSlots } = event.payload
  if (!timingSlots || timingSlots.length === 0) return

  const post = await getPostById(postId)
  if (!post) {
    logger.info(`[publishing-service] auto-reschedule: post ${postId} not found`)
    return
  }
  if (post.status !== 'draft' && post.status !== 'scheduled') {
    logger.info(
      `[publishing-service] auto-reschedule: skipping post ${postId} with status ${post.status}`,
    )
    return
  }

  const best = timingSlots.reduce((a, b) =>
    b.predictedEngagementScore > a.predictedEngagementScore ? b : a,
  )
  const scheduledAt = new Date(best.scheduledAt)
  if (isNaN(scheduledAt.getTime())) {
    logger.info(`[publishing-service] auto-reschedule: invalid slot for post ${postId}`)
    return
  }

  await updatePostScheduledAt(postId, scheduledAt)
  logger.info(
    `[publishing-service] auto-rescheduled post ${postId} to ${scheduledAt.toISOString()} ` +
      `(predicted score ${best.predictedEngagementScore})`,
  )
}

// ─── Scheduler loop ────────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 10_000 // 10 seconds
const LOOKAHEAD_MS = 60_000 // 60 seconds
const MAX_CONCURRENT_DISPATCH = 25

export function startSchedulerLoop(): void {
  logger.info('[publishing-service] scheduler loop started')

  // Crash recovery: posts stuck in 'publishing' by a dead replica are
  // requeued once at startup (age-gated to avoid touching live dispatches).
  requeueStalePublishing()
    .then((count) => {
      if (count > 0) logger.info(` requeued ${count} stale publishing post(s)`)
    })
    .catch((err) => {
      logger.error(
        { err: err instanceof Error ? err : new Error(String(err)) },
        '[publishing-service] failed to requeue stale posts',
      )
    })

  const tick = async () => {
    try {
      const cutoff = new Date(Date.now() + LOOKAHEAD_MS)
      // Claim atomically so concurrent replicas never double-publish.
      const duePosts = await claimScheduledPostsDue(cutoff, MAX_CONCURRENT_DISPATCH)

      if (duePosts.length > 0) {
        logger.info(` dispatching ${duePosts.length} due post(s)`)
      }

      // Dispatch all claimed posts concurrently
      await Promise.allSettled(duePosts.map(dispatchPost))
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err : new Error(String(err)) },
        '[publishing-service] scheduler tick error',
      )
    }

    setTimeout(tick, POLL_INTERVAL_MS)
  }

  // Start first tick
  setTimeout(tick, POLL_INTERVAL_MS)
}

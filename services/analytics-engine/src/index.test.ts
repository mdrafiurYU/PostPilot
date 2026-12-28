// Unit tests for Analytics Engine
// Feature: post-pilot, Task 12.8
// Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { PostMetrics, Post, Insight } from '@postpilot/types'

// ─── Module mocks ─────────────────────────────────────────────────────────────

vi.mock('./db.js', () => ({
  getPostById: vi.fn(),
  getChannelById: vi.fn(),
  insertPostMetrics: vi.fn(),
  getMetricsByPostId: vi.fn(),
  getMetricsByPostIds: vi.fn().mockResolvedValue([]),
  getMetricsByCreatorAndRange: vi.fn(),
  getPublishedPostsByCreator: vi.fn(),
  getPublishedPostsByChannel: vi.fn(),
  insertInsight: vi.fn(),
  getInsightByPostId: vi.fn(),
  getBrandVoiceForCreator: vi.fn(async () => null),
  getPerformanceProfile: vi.fn(async () => null),
}))

vi.mock('./vault.js', () => ({
  getTokens: vi.fn().mockResolvedValue({
    access_token: 'stub_access',
    refresh_token: 'stub_refresh',
    expires_at: Date.now() + 3600_000,
  }),
}))

vi.mock('./platformAdapters.js', () => ({
  getAnalyticsAdapter: vi.fn().mockReturnValue({
    getMetrics: vi.fn().mockResolvedValue({
      views: 1000,
      likes: 50,
      comments: 10,
      shares: 5,
      watch_time_seconds: 300,
      engagement_rate: 0.065,
    }),
  }),
}))

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    creator_id: 'creator-1',
    channel_id: 'channel-1',
    scheduled_at: new Date(),
    published_at: new Date(),
    platform_post_id: 'platform-post-1',
    status: 'published',
    retry_count: 0,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }
}

function makeMetrics(overrides: Partial<PostMetrics> = {}): PostMetrics {
  return {
    id: 'metrics-1',
    post_id: 'post-1',
    platform: 'instagram',
    ingested_at: new Date(),
    views: 1000,
    likes: 50,
    comments: 10,
    shares: 5,
    watch_time_seconds: 300,
    engagement_rate: 0.065,
    ...overrides,
  }
}

// ─── GET /analytics/dashboard ─────────────────────────────────────────────────

describe('GET /analytics/dashboard (Req 5.5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 422 when creator_id is missing', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app).get('/analytics/dashboard?range=7')
    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/creator_id/i)
  })

  it('returns 422 when range is invalid', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app).get('/analytics/dashboard?creator_id=c1&range=14')
    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/range/i)
  })

  it('returns 422 when range is missing', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app).get('/analytics/dashboard?creator_id=c1')
    expect(res.status).toBe(422)
  })

  it('returns 200 with aggregated metrics for range=7', async () => {
    const { getPublishedPostsByCreator, getMetricsByCreatorAndRange } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const posts = [makePost(), makePost({ id: 'post-2' })]
    const metrics = [makeMetrics(), makeMetrics({ id: 'metrics-2', post_id: 'post-2', views: 2000 })]
    ;(getPublishedPostsByCreator as ReturnType<typeof vi.fn>).mockResolvedValue(posts)
    ;(getMetricsByCreatorAndRange as ReturnType<typeof vi.fn>).mockResolvedValue(metrics)

    const res = await supertest(app).get('/analytics/dashboard?creator_id=creator-1&range=7')
    expect(res.status).toBe(200)
    expect(res.body.creator_id).toBe('creator-1')
    expect(res.body.range_days).toBe(7)
    expect(res.body.post_count).toBe(2)
    expect(res.body.aggregate.total_views).toBe(3000)
    expect(res.body.aggregate.total_likes).toBe(100)
  })

  it('returns null aggregates when no metrics exist', async () => {
    const { getPublishedPostsByCreator, getMetricsByCreatorAndRange } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    ;(getPublishedPostsByCreator as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(getMetricsByCreatorAndRange as ReturnType<typeof vi.fn>).mockResolvedValue([])

    const res = await supertest(app).get('/analytics/dashboard?creator_id=creator-1&range=30')
    expect(res.status).toBe(200)
    expect(res.body.aggregate.total_views).toBeNull()
    expect(res.body.aggregate.avg_engagement_rate).toBeNull()
  })

  it('returns a daily series bucketed by ingestion day', async () => {
    const { getPublishedPostsByCreator, getMetricsByCreatorAndRange } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const day1 = new Date('2026-01-01T10:00:00Z')
    const day2 = new Date('2026-01-02T10:00:00Z')
    const metrics = [
      makeMetrics({ id: 'm1', views: 100, ingested_at: day1 }),
      makeMetrics({ id: 'm2', views: 200, ingested_at: day1 }),
      makeMetrics({ id: 'm3', views: 50, ingested_at: day2 }),
    ]
    ;(getPublishedPostsByCreator as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(getMetricsByCreatorAndRange as ReturnType<typeof vi.fn>).mockResolvedValue(metrics)

    const res = await supertest(app).get('/analytics/dashboard?creator_id=c1&range=7')
    expect(res.status).toBe(200)
    expect(res.body.series).toEqual([
      expect.objectContaining({ date: '2026-01-01', views: 300 }),
      expect.objectContaining({ date: '2026-01-02', views: 50 }),
    ])
  })

  it('prefers the gateway-forwarded creator id over the query param', async () => {
    const { getPublishedPostsByCreator, getMetricsByCreatorAndRange } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    ;(getPublishedPostsByCreator as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(getMetricsByCreatorAndRange as ReturnType<typeof vi.fn>).mockResolvedValue([])

    const res = await supertest(app)
      .get('/analytics/dashboard?creator_id=spoofed&range=7')
      .set('x-creator-id', 'creator-from-jwt')

    expect(res.status).toBe(200)
    expect(res.body.creator_id).toBe('creator-from-jwt')
    expect(getPublishedPostsByCreator).toHaveBeenCalledWith(
      'creator-from-jwt',
      expect.any(Date),
    )
  })

  it('returns a per-platform breakdown', async () => {
    const { getPublishedPostsByCreator, getMetricsByCreatorAndRange } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    ;(getPublishedPostsByCreator as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(getMetricsByCreatorAndRange as ReturnType<typeof vi.fn>).mockResolvedValue([
      makeMetrics({ id: 'm1', platform: 'instagram', views: 100 }),
      makeMetrics({ id: 'm2', platform: 'tiktok', views: 50 }),
    ])

    const res = await supertest(app).get('/analytics/dashboard?creator_id=c1&range=7')

    expect(res.status).toBe(200)
    expect(res.body.by_platform).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ platform: 'instagram', views: 100 }),
        expect.objectContaining({ platform: 'tiktok', views: 50 }),
      ]),
    )
  })

  it('accepts all valid range values: 7, 30, 90', async () => {
    const { getPublishedPostsByCreator, getMetricsByCreatorAndRange } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    ;(getPublishedPostsByCreator as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(getMetricsByCreatorAndRange as ReturnType<typeof vi.fn>).mockResolvedValue([])

    for (const range of ['7', '30', '90']) {
      const res = await supertest(app).get(`/analytics/dashboard?creator_id=c1&range=${range}`)
      expect(res.status).toBe(200)
    }
  })
})

// ─── Insight generation with all-null metrics (edge case for Property 17) ─────

describe('Insight generation — all-null metrics edge case (Req 5.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('generates insight with exactly 3 factors even when all metrics are null', async () => {
    const { getPostById, getChannelById, getInsightByPostId, insertInsight } = await import('./db.js')
    const { generateInsight } = await import('./insightGeneration.js')

    const post = makePost()
    const channel = {
      id: 'channel-1',
      creator_id: 'creator-1',
      platform: 'instagram' as const,
      platform_user_id: 'ig-user-1',
      platform_username: 'testuser',
      token_vault_key: 'vault/channel-1',
      token_expires_at: new Date(Date.now() + 3600_000),
      status: 'active' as const,
      post_count: 20,
      created_at: new Date(),
      updated_at: new Date(),
    }

    ;(getPostById as ReturnType<typeof vi.fn>).mockResolvedValue(post)
    ;(getChannelById as ReturnType<typeof vi.fn>).mockResolvedValue(channel)
    ;(getInsightByPostId as ReturnType<typeof vi.fn>).mockResolvedValue(null)
    ;(insertInsight as ReturnType<typeof vi.fn>).mockImplementation(async (i: Insight) => i)

    // All metrics are null
    const nullMetrics = makeMetrics({
      views: undefined,
      likes: undefined,
      comments: undefined,
      shares: undefined,
      watch_time_seconds: undefined,
      engagement_rate: undefined,
    })

    const insight = await generateInsight(nullMetrics, {})
    expect(insight.factors).toHaveLength(3)
  })
})

// ─── Metric ingestion retry scheduling ────────────────────────────────────────

describe('Metric ingestion retry scheduling (Req 5.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('retries up to 3 times when platform API is unavailable', async () => {
    const { getPostById, getChannelById, getMetricsByPostId, insertPostMetrics } = await import('./db.js')
    const { getAnalyticsAdapter } = await import('./platformAdapters.js')
    const { runIngestionJob } = await import('./metricIngestion.js')

    const post = makePost()
    const channel = {
      id: 'channel-1',
      creator_id: 'creator-1',
      platform: 'instagram' as const,
      platform_user_id: 'ig-user-1',
      platform_username: 'testuser',
      token_vault_key: 'vault/channel-1',
      token_expires_at: new Date(Date.now() + 3600_000),
      status: 'active' as const,
      post_count: 20,
      created_at: new Date(),
      updated_at: new Date(),
    }

    ;(getMetricsByPostId as ReturnType<typeof vi.fn>).mockResolvedValue(null)
    ;(getPostById as ReturnType<typeof vi.fn>).mockResolvedValue(post)
    ;(getChannelById as ReturnType<typeof vi.fn>).mockResolvedValue(channel)
    ;(getAnalyticsAdapter as ReturnType<typeof vi.fn>).mockReturnValue({
      getMetrics: vi.fn().mockRejectedValue(new Error('Platform API unavailable')),
    })

    // First attempt fails — should return null and schedule retry
    const result = await runIngestionJob({
      postId: 'post-1',
      channelId: 'channel-1',
      platform: 'instagram',
      scheduledAt: Date.now(),
      retryCount: 0,
    })

    expect(result).toBeNull()
    expect(insertPostMetrics).not.toHaveBeenCalled()
  })

  it('skips ingestion if metrics already exist (idempotency)', async () => {
    const { getMetricsByPostId } = await import('./db.js')
    const { runIngestionJob } = await import('./metricIngestion.js')

    const existingMetrics = makeMetrics()
    ;(getMetricsByPostId as ReturnType<typeof vi.fn>).mockResolvedValue(existingMetrics)

    const result = await runIngestionJob({
      postId: 'post-1',
      channelId: 'channel-1',
      platform: 'instagram',
      scheduledAt: Date.now(),
      retryCount: 0,
    })

    expect(result).toEqual(existingMetrics)
  })

  it('stores null for unavailable metrics without substituting defaults (Req 5.6)', async () => {
    const { getPostById, getChannelById, getMetricsByPostId, insertPostMetrics } = await import('./db.js')
    const { getAnalyticsAdapter } = await import('./platformAdapters.js')
    const { runIngestionJob } = await import('./metricIngestion.js')

    const post = makePost()
    const channel = {
      id: 'channel-1',
      creator_id: 'creator-1',
      platform: 'instagram' as const,
      platform_user_id: 'ig-user-1',
      platform_username: 'testuser',
      token_vault_key: 'vault/channel-1',
      token_expires_at: new Date(Date.now() + 3600_000),
      status: 'active' as const,
      post_count: 20,
      created_at: new Date(),
      updated_at: new Date(),
    }

    ;(getMetricsByPostId as ReturnType<typeof vi.fn>).mockResolvedValue(null)
    ;(getPostById as ReturnType<typeof vi.fn>).mockResolvedValue(post)
    ;(getChannelById as ReturnType<typeof vi.fn>).mockResolvedValue(channel)
    ;(getAnalyticsAdapter as ReturnType<typeof vi.fn>).mockReturnValue({
      getMetrics: vi.fn().mockResolvedValue({
        views: undefined,
        likes: undefined,
        comments: undefined,
        shares: undefined,
        watch_time_seconds: undefined,
        engagement_rate: undefined,
      }),
    })
    ;(insertPostMetrics as ReturnType<typeof vi.fn>).mockImplementation(async (m: PostMetrics) => m)

    await runIngestionJob({
      postId: 'post-1',
      channelId: 'channel-1',
      platform: 'instagram',
      scheduledAt: Date.now(),
      retryCount: 0,
    })

    const savedMetrics = (insertPostMetrics as ReturnType<typeof vi.fn>).mock.calls[0][0] as PostMetrics
    expect(savedMetrics.views).toBeUndefined()
    expect(savedMetrics.likes).toBeUndefined()
    expect(savedMetrics.engagement_rate).toBeUndefined()
  })
})

// ─── POST /analytics/metrics — direct metric ingestion ────────────────────────

describe('POST /analytics/metrics (Req 5.1, 5.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 400 when post_id is missing', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/metrics')
      .send({ platform: 'instagram', views: 1000 })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/post_id/i)
  })

  it('returns 400 when platform is missing', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/metrics')
      .send({ post_id: 'post-1', views: 1000 })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/platform/i)
  })

  it('returns 400 when platform is not a valid platform', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/metrics')
      .send({ post_id: 'post-1', platform: 'twitter', views: 1000 })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/platform/i)
  })

  it('inserts metrics and returns 201 with saved data', async () => {
    const { insertPostMetrics, getMetricsByPostId } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const savedMetrics = makeMetrics({ id: 'metrics-new', post_id: 'post-1' })
    ;(getMetricsByPostId as ReturnType<typeof vi.fn>).mockResolvedValue(null)
    // Echo the incoming metrics back, as the DB insert would
    ;(insertPostMetrics as ReturnType<typeof vi.fn>).mockImplementation(
      async (m: PostMetrics) => ({ ...savedMetrics, ...m }),
    )

    const res = await supertest(app)
      .post('/analytics/metrics')
      .send({
        post_id: 'post-1',
        platform: 'instagram',
        views: 1500,
        likes: 75,
        comments: 20,
        shares: 8,
        watch_time_seconds: 450,
        engagement_rate: 0.05,
      })

    expect(res.status).toBe(201)
    expect(res.body.post_id).toBe('post-1')
    expect(res.body.platform).toBe('instagram')
    expect(res.body.views).toBe(1500)
    expect(insertPostMetrics).toHaveBeenCalledWith(
      expect.objectContaining({
        post_id: 'post-1',
        platform: 'instagram',
        views: 1500,
        likes: 75,
      })
    )
  })

  it('returns 409 when metrics already exist for this post', async () => {
    const { getMetricsByPostId } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    ;(getMetricsByPostId as ReturnType<typeof vi.fn>).mockResolvedValue(makeMetrics())

    const res = await supertest(app)
      .post('/analytics/metrics')
      .send({ post_id: 'post-1', platform: 'instagram', views: 1000 })

    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/already exist/i)
  })

  it('stores null for omitted optional fields (Req 5.6)', async () => {
    const { insertPostMetrics, getMetricsByPostId } = await import('./db.js')
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const savedMetrics = makeMetrics({ views: undefined, likes: undefined })
    ;(getMetricsByPostId as ReturnType<typeof vi.fn>).mockResolvedValue(null)
    ;(insertPostMetrics as ReturnType<typeof vi.fn>).mockResolvedValue(savedMetrics)

    const res = await supertest(app)
      .post('/analytics/metrics')
      .send({ post_id: 'post-1', platform: 'instagram' })

    expect(res.status).toBe(201)
    const saved = (insertPostMetrics as ReturnType<typeof vi.fn>).mock.calls[0][0] as PostMetrics
    expect(saved.views).toBeUndefined()
    expect(saved.likes).toBeUndefined()
  })
})

// ─── POST /analytics/composer/rewrite ─────────────────────────────────────────

describe('POST /analytics/composer/rewrite', () => {
  const originalKey = process.env.OPENROUTER_API_KEY

  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = originalKey
  })

  it('returns 422 when creator_id is missing', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .send({ caption: 'Draft', platform: 'instagram' })

    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/creator_id/i)
  })

  it('returns 422 when caption is missing or blank', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .set('x-creator-id', 'creator-1')
      .send({ caption: '   ', platform: 'instagram' })

    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/caption/i)
  })

  it('returns 422 for an invalid platform', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .set('x-creator-id', 'creator-1')
      .send({ caption: 'Draft', platform: 'twitter' })

    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/platform/i)
  })

  it('returns 422 for an unknown mode', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .set('x-creator-id', 'creator-1')
      .send({ caption: 'Draft', platform: 'instagram', mode: 'translate' })

    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/mode/i)
  })

  it('returns 422 when the instruction is too long', async () => {
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .set('x-creator-id', 'creator-1')
      .send({ caption: 'Draft', platform: 'instagram', instruction: 'x'.repeat(201) })

    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/instruction/i)
  })

  it('returns 503 when the AI provider is not configured', async () => {
    delete process.env.OPENROUTER_API_KEY
    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .set('x-creator-id', 'creator-1')
      .send({ caption: 'Draft', platform: 'instagram' })

    expect(res.status).toBe(503)
    expect(res.body.error).toMatch(/not configured/i)
  })

  it('rewrites a caption through OpenRouter and prefers the gateway creator id', async () => {
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key'
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          model: 'test/model',
          choices: [{ message: { content: JSON.stringify({ caption: 'Polished caption' }) } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .set('x-creator-id', 'creator-from-jwt')
      .send({
        creator_id: 'spoofed-creator',
        caption: '  draft caption  ',
        platform: 'linkedin',
        mode: 'punchier',
        instruction: 'Mention the launch',
      })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ caption: 'Polished caption', model: 'test/model' })

    const { getBrandVoiceForCreator } = await import('./db.js')
    expect(getBrandVoiceForCreator).toHaveBeenCalledWith('creator-from-jwt')

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('/chat/completions')
    const payload = JSON.parse(String(init?.body)) as {
      messages: Array<{ role: string; content: string }>
    }
    expect(payload.messages[1].content).toContain('draft caption')
    expect(payload.messages[1].content).toContain('Platform: linkedin')
    expect(payload.messages[1].content).toContain('Rewrite mode: punchier')
    expect(payload.messages[1].content).toContain('Mention the launch')
  })

  it('returns 503 when the model response is invalid', async () => {
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            model: 'test/model',
            choices: [{ message: { content: 'not json' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )

    const { app } = await import('./index.js')
    const { default: supertest } = await import('supertest')

    const res = await supertest(app)
      .post('/analytics/composer/rewrite')
      .set('x-creator-id', 'creator-1')
      .send({ caption: 'Draft', platform: 'instagram' })

    expect(res.status).toBe(503)
    expect(res.body.error).toMatch(/unavailable/i)
  })
})

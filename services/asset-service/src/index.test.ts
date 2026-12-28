// Unit tests for Asset Service HTTP routes
import { describe, it, expect, vi, beforeAll } from 'vitest'
import request from 'supertest'
import type { Asset, AssetStatus } from '@postpilot/types'

const mockInsertAsset = vi.fn()
const mockGetAssetById = vi.fn()
const mockGetAssetsByCreator = vi.fn()
const mockCountAssetsByCreator = vi.fn()
const mockUpdateAssetStatus = vi.fn()
const mockGetAdaptationsByAssetId = vi.fn()
const mockGetClipsByAssetId = vi.fn()
const mockGetApprovalMediaByToken = vi.fn()
const mockSoftDeleteAsset = vi.fn()
const mockPingDatabase = vi.fn()
const mockPingRedis = vi.fn()
const mockCloseHealthRedis = vi.fn()
const mockGeneratePresignedUploadUrl = vi.fn()
const mockGeneratePresignedDownloadUrl = vi.fn()
const mockDeleteGcsObject = vi.fn()
const mockPublishEvent = vi.fn()

vi.mock('./db.js', () => ({
  insertAsset: mockInsertAsset,
  getAssetById: mockGetAssetById,
  getAssetsByCreator: mockGetAssetsByCreator,
  countAssetsByCreator: mockCountAssetsByCreator,
  updateAssetStatus: mockUpdateAssetStatus,
  getAdaptationsByAssetId: mockGetAdaptationsByAssetId,
  getClipsByAssetId: mockGetClipsByAssetId,
  getApprovalMediaByToken: mockGetApprovalMediaByToken,
  softDeleteAsset: mockSoftDeleteAsset,
  pingDatabase: mockPingDatabase,
  closePool: vi.fn(),
}))

vi.mock('@postpilot/queue', () => ({
  pingRedis: mockPingRedis,
  closeHealthRedis: mockCloseHealthRedis,
}))
vi.mock('./gcs.js', () => ({
  generatePresignedUploadUrl: mockGeneratePresignedUploadUrl,
  generatePresignedDownloadUrl: mockGeneratePresignedDownloadUrl,
  deleteGcsObject: mockDeleteGcsObject,
}))
vi.mock('./messageBus.js', () => ({ publishEvent: mockPublishEvent }))

// Imported in beforeAll so the hoisted vi.mock factories above are initialized first.
let app: import('express').Express
beforeAll(async () => {
  ({ app } = await import('./index.js'))
})

const mockAsset: Asset = {
  id: 'asset-1',
  creator_id: 'creator-1',
  filename: 'video.mp4',
  media_type: 'video',
  format: 'mp4',
  file_size_bytes: 100_000_000,
  s3_key: 'assets/asset-1/original/video.mp4',
  status: 'uploading',
  created_at: new Date(),
  updated_at: new Date(),
}

describe('POST /assets — initiate upload', () => {
  it('returns 201 with asset and uploadUrl for valid request', async () => {
    mockGeneratePresignedUploadUrl.mockResolvedValue('https://storage.googleapis.com/upload/url')
    mockInsertAsset.mockResolvedValue(mockAsset)

    const res = await request(app)
      .post('/assets')
      .send({ filename: 'video.mp4', file_size_bytes: 100_000_000, creator_id: 'creator-1' })

    expect(res.status).toBe(201)
    expect(res.body.asset).toMatchObject({ filename: 'video.mp4', media_type: 'video', status: 'uploading' })
    expect(res.body.uploadUrl).toBe('https://storage.googleapis.com/upload/url')
  })

  it('prefers the gateway-forwarded creator id over the request body', async () => {
    mockGeneratePresignedUploadUrl.mockResolvedValue('https://storage.googleapis.com/upload/url')
    mockInsertAsset.mockImplementation(async (asset) => asset)

    const res = await request(app)
      .post('/assets')
      .set('x-creator-id', 'creator-from-jwt')
      .send({ filename: 'video.mp4', file_size_bytes: 100_000, creator_id: 'spoofed-creator' })

    expect(res.status).toBe(201)
    expect(mockInsertAsset).toHaveBeenCalledWith(
      expect.objectContaining({ creator_id: 'creator-from-jwt' }),
    )
  })

  it('returns 422 when filename is missing', async () => {
    const res = await request(app)
      .post('/assets')
      .send({ file_size_bytes: 100, creator_id: 'creator-1' })
    expect(res.status).toBe(422)
    expect(res.body.errors[0].field).toBe('filename')
  })

  it('returns 422 when file_size_bytes is not positive', async () => {
    const res = await request(app)
      .post('/assets')
      .send({ filename: 'video.mp4', file_size_bytes: 0, creator_id: 'creator-1' })
    expect(res.status).toBe(422)
    expect(res.body.errors[0].field).toBe('file_size_bytes')
  })

  it('returns 422 when creator_id is missing', async () => {
    const res = await request(app)
      .post('/assets')
      .send({ filename: 'video.mp4', file_size_bytes: 100 })
    expect(res.status).toBe(422)
    expect(res.body.errors[0].field).toBe('creator_id')
  })

  it('returns 422 for unsupported format', async () => {
    const res = await request(app)
      .post('/assets')
      .send({ filename: 'document.pdf', file_size_bytes: 100, creator_id: 'creator-1' })
    expect(res.status).toBe(422)
    expect(res.body.errors[0].field).toBe('filename')
  })
})

describe('POST /assets/:id/confirm — confirm upload', () => {
  it('returns 200 when asset is in uploading state', async () => {
    mockGetAssetById.mockResolvedValue(mockAsset)
    mockUpdateAssetStatus.mockResolvedValue(undefined)
    mockPublishEvent.mockResolvedValue(undefined)
    const res = await request(app).post('/assets/asset-1/confirm')
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(mockUpdateAssetStatus).toHaveBeenCalledWith('asset-1', 'uploaded')
    expect(mockPublishEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'asset.uploaded' }),
    )
  })
  it('returns 404 when asset does not exist', async () => {
    mockGetAssetById.mockResolvedValue(null)
    const res = await request(app).post('/assets/nonexistent/confirm')
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Asset not found')
  })
  it('returns 409 when asset is not in uploading state', async () => {
    const alreadyUploaded = { ...mockAsset, status: 'uploaded' as AssetStatus }
    mockGetAssetById.mockResolvedValue(alreadyUploaded)
    const res = await request(app).post('/assets/asset-1/confirm')
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('Asset is not in uploading state')
  })
})

describe('GET /assets — paginated list', () => {
  it('returns assets with the total count and echoes limit/offset', async () => {
    mockGetAssetsByCreator.mockResolvedValue([mockAsset])
    mockCountAssetsByCreator.mockResolvedValue(25)

    const res = await request(app).get('/assets?creator_id=creator-1&limit=10&offset=20')

    expect(res.status).toBe(200)
    expect(res.body.total).toBe(25)
    expect(res.body.limit).toBe(10)
    expect(res.body.offset).toBe(20)
    expect(res.body.assets).toHaveLength(1)
    expect(mockGetAssetsByCreator).toHaveBeenCalledWith('creator-1', 10, 20, {
      status: undefined,
      mediaType: undefined,
      q: undefined,
    })
  })

  it('defaults to limit 100 / offset 0', async () => {
    mockGetAssetsByCreator.mockResolvedValue([])
    mockCountAssetsByCreator.mockResolvedValue(0)

    const res = await request(app).get('/assets?creator_id=creator-1')

    expect(res.status).toBe(200)
    expect(res.body.limit).toBe(100)
    expect(res.body.offset).toBe(0)
    expect(mockGetAssetsByCreator).toHaveBeenCalledWith('creator-1', 100, 0, {
      status: undefined,
      mediaType: undefined,
      q: undefined,
    })
  })

  it('clamps limit to 200 and rejects negative offsets', async () => {
    mockGetAssetsByCreator.mockResolvedValue([])
    mockCountAssetsByCreator.mockResolvedValue(0)

    const res = await request(app).get('/assets?creator_id=creator-1&limit=9999&offset=-5')

    expect(res.body.limit).toBe(200)
    expect(res.body.offset).toBe(0)
  })

  it('returns 422 when creator_id is missing', async () => {
    const res = await request(app).get('/assets')
    expect(res.status).toBe(422)
  })
})

describe('GET /ready — readiness probe', () => {
  it('returns 200 when the database and Redis are reachable', async () => {
    mockPingDatabase.mockResolvedValue(undefined)
    mockPingRedis.mockResolvedValue(undefined)

    const res = await request(app).get('/ready')

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ status: 'ready', service: 'asset-service' })
  })

  it('returns 503 when the database is unreachable', async () => {
    mockPingDatabase.mockRejectedValue(new Error('db down'))
    mockPingRedis.mockResolvedValue(undefined)

    const res = await request(app).get('/ready')

    expect(res.status).toBe(503)
    expect(res.body.status).toBe('not_ready')
  })

  it('returns 503 when Redis is unreachable', async () => {
    mockPingDatabase.mockResolvedValue(undefined)
    mockPingRedis.mockRejectedValue(new Error('redis down'))

    const res = await request(app).get('/ready')

    expect(res.status).toBe(503)
    expect(res.body.status).toBe('not_ready')
  })
})

describe('GET /assets/:id — get asset metadata', () => {
  it('returns 200 with asset when found', async () => {
    mockGetAssetById.mockResolvedValue(mockAsset)
    const res = await request(app).get('/assets/asset-1')
    expect(res.status).toBe(200)
    expect(res.body.id).toBe('asset-1')
    expect(res.body.filename).toBe('video.mp4')
  })
  it('returns 404 when asset not found', async () => {
    mockGetAssetById.mockResolvedValue(null)
    const res = await request(app).get('/assets/nonexistent')
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Asset not found')
  })
})

describe('GET /assets/:id/adaptations — list adaptations', () => {
  it('returns 200 with adaptations list', async () => {
    mockGetAssetById.mockResolvedValue(mockAsset)
    mockGetAdaptationsByAssetId.mockResolvedValue([{
      id: 'adaptation-1', asset_id: 'asset-1', platform: 'tiktok',
      format_variant: 'reels', aspect_ratio: '9:16', codec: 'h264',
      s3_key: 'assets/asset-1/adaptations/tiktok_reels_9x16.mp4',
      status: 'ready', created_at: new Date(),
    }])
    mockGeneratePresignedDownloadUrl.mockResolvedValue('https://storage.googleapis.com/signed/url')
    const res = await request(app).get('/assets/asset-1/adaptations')
    expect(res.status).toBe(200)
    expect(res.body.adaptations).toHaveLength(1)
    expect(res.body.adaptations[0].platform).toBe('tiktok')
    expect(res.body.adaptations[0].url).toBe('https://storage.googleapis.com/signed/url')
  })
  it('still returns the adaptation when signing the URL fails', async () => {
    mockGetAssetById.mockResolvedValue(mockAsset)
    mockGetAdaptationsByAssetId.mockResolvedValue([{
      id: 'adaptation-2', asset_id: 'asset-1', platform: 'youtube',
      format_variant: 'shorts', aspect_ratio: '9:16', codec: 'h264',
      s3_key: 'assets/asset-1/adaptations/youtube_shorts_9x16.mp4',
      status: 'ready', created_at: new Date(),
    }])
    mockGeneratePresignedDownloadUrl.mockRejectedValue(new Error('no credentials'))
    const res = await request(app).get('/assets/asset-1/adaptations')
    expect(res.status).toBe(200)
    expect(res.body.adaptations[0].url).toBeUndefined()
  })
  it('returns 404 when asset not found', async () => {
    mockGetAssetById.mockResolvedValue(null)
    const res = await request(app).get('/assets/nonexistent/adaptations')
    expect(res.status).toBe(404)
  })
})

describe('GET /assets/:id/clips — clips and captions', () => {
  it('returns clips with signed URLs and captions', async () => {
    mockGetAssetById.mockResolvedValue(mockAsset)
    mockGetClipsByAssetId.mockResolvedValue([
      {
        id: 'clip-1',
        asset_id: 'asset-1',
        start_seconds: 0,
        end_seconds: 30,
        duration_seconds: 30,
        engagement_score: 0.8,
        s3_key: 'clips/asset-1/clip-1.mp4',
        subtitles_s3_key: 'subtitles/asset-1/subtitles.srt',
        captions: [
          {
            id: 'caption-1',
            clip_id: 'clip-1',
            asset_id: 'asset-1',
            platform: 'tiktok',
            text: 'Great clip #viral',
            character_count: 16,
            hashtags: ['viral'],
            created_at: new Date(),
          },
        ],
        created_at: new Date(),
      },
    ])
    mockGeneratePresignedDownloadUrl.mockResolvedValue('https://storage.googleapis.com/signed/clip')

    const res = await request(app).get('/assets/asset-1/clips')

    expect(res.status).toBe(200)
    expect(res.body.clips).toHaveLength(1)
    expect(res.body.clips[0].url).toBe('https://storage.googleapis.com/signed/clip')
    expect(res.body.clips[0].subtitles_url).toBe('https://storage.googleapis.com/signed/clip')
    expect(res.body.clips[0].captions[0].hashtags).toEqual(['viral'])
  })

  it('returns 404 when asset not found', async () => {
    mockGetAssetById.mockResolvedValue(null)
    const res = await request(app).get('/assets/missing/clips')
    expect(res.status).toBe(404)
  })
})

describe('GET /public/media/approvals/:token — public media preview', () => {
  it('returns a signed preview URL for valid approval media', async () => {
    mockGetApprovalMediaByToken.mockResolvedValue({
      filename: 'clip.mp4',
      media_type: 'video',
      format: 'mp4',
      s3_key: 'clips/asset-1/clip-1.mp4',
      clip_id: 'clip-1',
    })
    mockGeneratePresignedDownloadUrl.mockResolvedValue('https://storage.googleapis.com/signed/pending-clip')

    const res = await request(app).get('/public/media/approvals/token-123')

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      url: 'https://storage.googleapis.com/signed/pending-clip',
      media_type: 'video',
      format: 'mp4',
      filename: 'clip.mp4',
    })
    expect(mockGetApprovalMediaByToken).toHaveBeenCalledWith('token-123')
    expect(mockGeneratePresignedDownloadUrl).toHaveBeenCalledWith('clips/asset-1/clip-1.mp4')
  })

  it('returns 404 for unknown or withdrawn approval tokens', async () => {
    mockGetApprovalMediaByToken.mockResolvedValue(null)
    const res = await request(app).get('/public/media/approvals/missing')
    expect(res.status).toBe(404)
  })

  it('returns 502 when signing fails', async () => {
    mockGetApprovalMediaByToken.mockResolvedValue({
      filename: 'image.jpg',
      media_type: 'image',
      format: 'jpeg',
      s3_key: 'assets/asset-1/original/image.jpg',
      clip_id: null,
    })
    mockGeneratePresignedDownloadUrl.mockRejectedValueOnce(new Error('GCS unavailable'))
    const res = await request(app).get('/public/media/approvals/token-123')
    expect(res.status).toBe(502)
  })
})

describe('DELETE /assets/:id — soft delete asset', () => {
  it('returns 204 when asset deleted successfully', async () => {
    mockGetAssetById.mockResolvedValue(mockAsset)
    mockSoftDeleteAsset.mockResolvedValue(undefined)
    mockDeleteGcsObject.mockResolvedValue(undefined)
    mockGetAdaptationsByAssetId.mockResolvedValue([])
    const res = await request(app).delete('/assets/asset-1')
    expect(res.status).toBe(204)
    expect(mockSoftDeleteAsset).toHaveBeenCalledWith('asset-1')
    expect(mockDeleteGcsObject).toHaveBeenCalledWith('assets/asset-1/original/video.mp4')
  })
  it('returns 404 when asset not found', async () => {
    mockGetAssetById.mockResolvedValue(null)
    const res = await request(app).delete('/assets/nonexistent')
    expect(res.status).toBe(404)
  })
})

describe('GET /health', () => {
  it('returns 200 with ok status', async () => {
    const res = await request(app).get('/health')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
    expect(res.body.service).toBe('asset-service')
  })
})
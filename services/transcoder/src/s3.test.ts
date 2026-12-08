import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockUpload = vi.fn().mockResolvedValue([])
const mockDownload = vi.fn().mockResolvedValue([Buffer.from('data')])

vi.mock('@google-cloud/storage', () => ({
  Storage: vi.fn().mockImplementation(() => ({
    bucket: vi.fn().mockReturnValue({
      upload: mockUpload,
      file: vi.fn().mockReturnValue({
        download: mockDownload,
      }),
    }),
  })),
}))

vi.mock('fs/promises', () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
}))

describe('transcoder s3/GCS storage', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('operates in stub mode by default in test env', async () => {
    const { uploadToS3, downloadFromS3 } = await import('./s3.js')
    expect(await uploadToS3('/tmp/a.mp4', 'k/a.mp4')).toBe('k/a.mp4')
    expect(await downloadFromS3('k/src.mp4', '/tmp/src.mp4')).toBe('/tmp/src.mp4')
    expect(mockUpload).not.toHaveBeenCalled()
    expect(mockDownload).not.toHaveBeenCalled()
  })

  it('calls @google-cloud/storage when STUB_GCS=false', async () => {
    process.env.STUB_GCS = 'false'
    const { uploadToS3, downloadFromS3 } = await import('./s3.js')

    await uploadToS3('/tmp/a.mp4', 'k/a.mp4')
    expect(mockUpload).toHaveBeenCalledWith('/tmp/a.mp4', { destination: 'k/a.mp4' })

    await downloadFromS3('k/src.mp4', '/tmp/dl/src.mp4')
    expect(mockDownload).toHaveBeenCalledWith({ destination: '/tmp/dl/src.mp4' })
  })
})

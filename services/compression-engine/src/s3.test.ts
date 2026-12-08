import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockUpload = vi.fn().mockResolvedValue([])
const mockSave = vi.fn().mockResolvedValue(undefined)
const mockDownload = vi.fn().mockResolvedValue([Buffer.from('data')])

vi.mock('@google-cloud/storage', () => ({
  Storage: vi.fn().mockImplementation(() => ({
    bucket: vi.fn().mockReturnValue({
      upload: mockUpload,
      file: vi.fn().mockReturnValue({
        save: mockSave,
        download: mockDownload,
      }),
    }),
  })),
}))

vi.mock('fs/promises', () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
}))

describe('compression-engine s3/GCS storage', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('operates in stub mode by default in test env', async () => {
    const { uploadToS3, uploadStringToS3, downloadFromS3 } = await import('./s3.js')

    expect(await uploadToS3('/tmp/in.mp4', 'assets/a/out.mp4')).toBe('assets/a/out.mp4')
    expect(await uploadStringToS3('#EXTM3U', 'assets/a/m.m3u8')).toBe('assets/a/m.m3u8')
    expect(await downloadFromS3('assets/a/src.mp4', '/tmp/src.mp4')).toBe('/tmp/src.mp4')
    expect(mockUpload).not.toHaveBeenCalled()
    expect(mockSave).not.toHaveBeenCalled()
    expect(mockDownload).not.toHaveBeenCalled()
  })

  it('calls @google-cloud/storage when STUB_GCS=false', async () => {
    process.env.STUB_GCS = 'false'
    const { uploadToS3, uploadStringToS3, downloadFromS3 } = await import('./s3.js')

    await uploadToS3('/tmp/in.mp4', 'assets/a/out.mp4')
    expect(mockUpload).toHaveBeenCalledWith('/tmp/in.mp4', { destination: 'assets/a/out.mp4' })

    await uploadStringToS3('#EXTM3U', 'assets/a/m.m3u8')
    expect(mockSave).toHaveBeenCalledWith('#EXTM3U', { contentType: 'application/vnd.apple.mpegurl' })

    await downloadFromS3('assets/a/src.mp4', '/tmp/dl/src.mp4')
    expect(mockDownload).toHaveBeenCalledWith({ destination: '/tmp/dl/src.mp4' })
  })
})

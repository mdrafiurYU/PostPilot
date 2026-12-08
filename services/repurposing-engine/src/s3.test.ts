import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockUpload = vi.fn().mockResolvedValue([])
const mockSave = vi.fn().mockResolvedValue(undefined)
const mockDownload = vi.fn().mockResolvedValue([Buffer.from('audio-bytes')])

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

describe('repurposing-engine s3/GCS storage', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('operates in stub mode by default in test env', async () => {
    const { uploadToS3, uploadStringToS3, downloadFromS3, downloadBufferFromS3 } = await import('./s3.js')

    expect(await uploadToS3('/tmp/c.mp4', 'clips/c.mp4')).toBe('clips/c.mp4')
    expect(await uploadStringToS3('srt', 'subtitles/s.srt')).toBe('subtitles/s.srt')
    expect(await downloadFromS3('assets/v.mp4', '/tmp/v.mp4')).toBe('/tmp/v.mp4')
    expect(await downloadBufferFromS3('assets/v.mp4')).toEqual(Buffer.alloc(0))
    expect(mockUpload).not.toHaveBeenCalled()
    expect(mockDownload).not.toHaveBeenCalled()
  })

  it('calls @google-cloud/storage when STUB_GCS=false', async () => {
    process.env.STUB_GCS = 'false'
    const { uploadToS3, uploadStringToS3, downloadFromS3, downloadBufferFromS3 } = await import('./s3.js')

    await uploadToS3('/tmp/c.mp4', 'clips/c.mp4')
    expect(mockUpload).toHaveBeenCalledWith('/tmp/c.mp4', { destination: 'clips/c.mp4' })

    await uploadStringToS3('srt', 'subtitles/s.srt')
    expect(mockSave).toHaveBeenCalledWith('srt', { contentType: 'text/plain; charset=utf-8' })

    await downloadFromS3('assets/v.mp4', '/tmp/v.mp4')
    expect(mockDownload).toHaveBeenCalledWith({ destination: '/tmp/v.mp4' })

    const buf = await downloadBufferFromS3('assets/v.mp4')
    expect(buf).toEqual(Buffer.from('audio-bytes'))
  })
})

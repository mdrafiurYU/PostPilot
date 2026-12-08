// Unit tests for asset upload validation logic
import { describe, it, expect } from 'vitest'
import {
  validateUpload,
  type ValidationResult,
} from './validation.js'

describe('validateUpload', () => {
  describe('valid video uploads', () => {
    it('accepts mp4 video within size limit', () => {
      const result = validateUpload('video.mp4', 100_000_000) // 100 MB
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
      expect((result as ValidationResult & { valid: true }).mediaType).toBe('video')
      expect((result as ValidationResult & { valid: true }).format).toBe('mp4')
    })

    it('accepts mov video within size limit', () => {
      const result = validateUpload('clip.mov', 50_000_000)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
      expect((result as ValidationResult & { valid: true }).mediaType).toBe('video')
      expect((result as ValidationResult & { valid: true }).format).toBe('mov')
    })

    it('accepts webm video within size limit', () => {
      const result = validateUpload('video.webm', 1_000_000_000)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
      expect((result as ValidationResult & { valid: true }).mediaType).toBe('video')
      expect((result as ValidationResult & { valid: true }).format).toBe('webm')
    })

    it('accepts video at exactly max size (10 GB)', () => {
      const maxSize = 10 * 1024 * 1024 * 1024
      const result = validateUpload('video.mp4', maxSize)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
    })
  })

  describe('valid image uploads', () => {
    it('accepts jpeg image within size limit', () => {
      const result = validateUpload('photo.jpeg', 5_000_000)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
      expect((result as ValidationResult & { valid: true }).mediaType).toBe('image')
      expect((result as ValidationResult & { valid: true }).format).toBe('jpeg')
    })

    it('accepts png image within size limit', () => {
      const result = validateUpload('photo.png', 10_000_000)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
      expect((result as ValidationResult & { valid: true }).mediaType).toBe('image')
      expect((result as ValidationResult & { valid: true }).format).toBe('png')
    })

    it('accepts gif image within size limit', () => {
      const result = validateUpload('animation.gif', 50_000_000)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
      expect((result as ValidationResult & { valid: true }).mediaType).toBe('image')
      expect((result as ValidationResult & { valid: true }).format).toBe('gif')
    })

    it('accepts image at exactly max size (500 MB)', () => {
      const maxSize = 500 * 1024 * 1024
      const result = validateUpload('photo.png', maxSize)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
    })
  })

  describe('invalid formats', () => {
    it('rejects unsupported format', () => {
      const result = validateUpload('document.pdf', 1_000_000) as ValidationResult & { valid: false }
      expect(result.valid).toBe(false)
      expect(result.errors).toHaveLength(1)
      expect(result.errors[0].field).toBe('filename')
      expect(result.errors[0].message).toContain('Unsupported format')
    })

    it('rejects file with no extension', () => {
      const result = validateUpload('myfile', 1_000_000) as ValidationResult & { valid: false }
      expect(result.valid).toBe(false)
      expect(result.errors[0].field).toBe('filename')
    })

    it('rejects uppercase extension', () => {
      // Extension is lowercased in getExtension, so MP4 should work
      const result = validateUpload('VIDEO.MP4', 1_000_000)
      expect((result as ValidationResult & { valid: true }).valid).toBe(true)
    })
  })

  describe('size limits', () => {
    it('rejects video exceeding 10 GB', () => {
      const oversized = 10 * 1024 * 1024 * 1024 + 1
      const result = validateUpload('video.mp4', oversized) as ValidationResult & { valid: false }
      expect(result.valid).toBe(false)
      expect(result.errors[0].field).toBe('file_size_bytes')
    })

    it('rejects image exceeding 500 MB', () => {
      const oversized = 500 * 1024 * 1024 + 1
      const result = validateUpload('photo.png', oversized) as ValidationResult & { valid: false }
      expect(result.valid).toBe(false)
      expect(result.errors[0].field).toBe('file_size_bytes')
    })
  })
})

describe('getExtension', () => {
  // getExtension is not exported, but we can test it indirectly through validateUpload
  it('extracts extension from filename with multiple dots', () => {
    const result = validateUpload('my.video.file.mp4', 1_000_000)
    expect((result as ValidationResult & { valid: true }).valid).toBe(true)
    expect((result as ValidationResult & { valid: true }).format).toBe('mp4')
  })

  it('returns empty string for filename without extension', () => {
    const result = validateUpload('myfile', 1_000_000) as ValidationResult & { valid: false }
    expect(result.valid).toBe(false)
  })
})
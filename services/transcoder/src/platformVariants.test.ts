// Unit tests for transcoder platform variants
import { describe, it, expect } from 'vitest'
import { PLATFORM_VARIANTS } from './platformVariants.js'
import type { Platform } from '@postpilot/types'

const PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook']

describe('PLATFORM_VARIANTS', () => {
  it('has exactly 7 platform variants', () => {
    expect(PLATFORM_VARIANTS).toHaveLength(7)
  })

  it('covers all 5 platforms', () => {
    const platformsCovered = new Set(PLATFORM_VARIANTS.map((v) => v.platform))
    for (const p of PLATFORMS) {
      expect(platformsCovered.has(p)).toBe(true)
    }
  })

  it('each variant has a valid platform', () => {
    for (const v of PLATFORM_VARIANTS) {
      expect(PLATFORMS).toContain(v.platform)
    }
  })

  it('each variant has a valid codec (h264 or av1)', () => {
    for (const v of PLATFORM_VARIANTS) {
      expect(['h264', 'av1']).toContain(v.codec)
    }
  })

  it('each variant has positive dimensions', () => {
    for (const v of PLATFORM_VARIANTS) {
      expect(v.width).toBeGreaterThan(0)
      expect(v.height).toBeGreaterThan(0)
    }
  })

  it('each variant has a non-empty formatVariant', () => {
    for (const v of PLATFORM_VARIANTS) {
      expect(v.formatVariant.length).toBeGreaterThan(0)
    }
  })

  it('each variant has a valid aspect ratio format', () => {
    for (const v of PLATFORM_VARIANTS) {
      const parts = v.aspectRatio.split(':')
      expect(parts).toHaveLength(2)
      expect(parseInt(parts[0], 10)).toBeGreaterThan(0)
      expect(parseInt(parts[1], 10)).toBeGreaterThan(0)
    }
  })

  it('tiktok has 9:16 aspect ratio with h264', () => {
    const tiktok = PLATFORM_VARIANTS.find((v) => v.platform === 'tiktok' && v.formatVariant === 'reels')
    expect(tiktok).toBeDefined()
    expect(tiktok!.aspectRatio).toBe('9:16')
    expect(tiktok!.codec).toBe('h264')
    expect(tiktok!.width).toBe(1080)
    expect(tiktok!.height).toBe(1920)
  })

  it('instagram has reels (9:16) and feed (1:1) variants', () => {
    const instagramReels = PLATFORM_VARIANTS.find((v) => v.platform === 'instagram' && v.formatVariant === 'reels')
    const instagramFeed = PLATFORM_VARIANTS.find((v) => v.platform === 'instagram' && v.formatVariant === 'feed')
    expect(instagramReels).toBeDefined()
    expect(instagramFeed).toBeDefined()
    expect(instagramReels!.aspectRatio).toBe('9:16')
    expect(instagramFeed!.aspectRatio).toBe('1:1')
  })

  it('youtube has watch (16:9) variant', () => {
    const youtube = PLATFORM_VARIANTS.find((v) => v.platform === 'youtube')
    expect(youtube).toBeDefined()
    expect(youtube!.aspectRatio).toBe('16:9')
    expect(youtube!.width).toBe(1920)
    expect(youtube!.height).toBe(1080)
  })

  it('linkedin has feed (1:1) variant', () => {
    const linkedin = PLATFORM_VARIANTS.find((v) => v.platform === 'linkedin')
    expect(linkedin).toBeDefined()
    expect(linkedin!.aspectRatio).toBe('1:1')
    expect(linkedin!.width).toBe(1080)
    expect(linkedin!.height).toBe(1080)
  })

  it('facebook has reels (9:16) and watch (16:9) variants', () => {
    const facebookReels = PLATFORM_VARIANTS.find((v) => v.platform === 'facebook' && v.formatVariant === 'reels')
    const facebookWatch = PLATFORM_VARIANTS.find((v) => v.platform === 'facebook' && v.formatVariant === 'watch')
    expect(facebookReels).toBeDefined()
    expect(facebookWatch).toBeDefined()
    expect(facebookReels!.aspectRatio).toBe('9:16')
    expect(facebookWatch!.aspectRatio).toBe('16:9')
  })
})
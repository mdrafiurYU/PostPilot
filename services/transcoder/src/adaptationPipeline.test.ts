// Unit tests for transcoder adaptation pipeline logic
import { describe, it, expect } from 'vitest'
import {
  buildCropScaleFilter,
  buildVideoCodecArgs,
} from './adaptationPipeline.js'
import type { PlatformVariant } from './platformVariants.js'

describe('buildCropScaleFilter', () => {
  it('produces even crop dimensions for H.264 compatibility', () => {
    // Source 100x100, target 100x100 (1:1) → crop 100x100 (even)
    const filter = buildCropScaleFilter(100, 100, 100, 100)
    expect(filter).toContain('crop=100:100')
    expect(filter).toContain('scale=100:100')
  })

  it('crops wider source to match taller target aspect ratio', () => {
    // Source 1920x1080 (16:9), target 1080x1920 (9:16)
    // Source is wider than target → crop sides
    // cropH = 1080, cropW = round(1080 * 9/16) = round(607.5) = 608
    // But 608 is even, so cropW stays 608
    const filter = buildCropScaleFilter(1920, 1080, 1080, 1920)
    expect(filter).toMatch(/crop=\d+:\d+/)
    expect(filter).toMatch(/scale=\d+:\d+/)
  })

  it('crops taller source to match wider target aspect ratio', () => {
    // Source 1080x1920 (9:16), target 1920x1080 (16:9)
    // Source is taller than target → crop top/bottom
    const filter = buildCropScaleFilter(1080, 1920, 1920, 1080)
    expect(filter).toMatch(/crop=\d+:\d+/)
    expect(filter).toMatch(/scale=\d+:\d+/)
  })

  it('never upscales beyond source dimensions', () => {
    // Source 360x640 (small), target 1920x1080 (large)
    // scaleW = min(1920, cropW) where cropW <= 360
    const filter = buildCropScaleFilter(360, 640, 1920, 1080)
    // scale width should not exceed 360
    const scaleMatch = filter.match(/scale=(\d+):/)
    expect(scaleMatch).not.toBeNull()
    expect(parseInt(scaleMatch![1], 10)).toBeLessThanOrEqual(360)
  })

  it('ensures even crop dimensions', () => {
    // Source 101x101 (odd), target 100x100
    const filter = buildCropScaleFilter(101, 101, 100, 100)
    // cropW = 101 (odd → 100), cropH = 101 (odd → 100)
    expect(filter).toContain('crop=100:100')
  })

  it('handles square source to square target', () => {
    const filter = buildCropScaleFilter(1080, 1080, 1080, 1080)
    expect(filter).toContain('crop=1080:1080')
    expect(filter).toContain('scale=1080:1080')
  })

  it('includes center crop positioning', () => {
    const filter = buildCropScaleFilter(1920, 1080, 1080, 1920)
    expect(filter).toContain('(iw-')
    expect(filter).toContain('(ih-')
  })
})

describe('buildVideoCodecArgs', () => {
  it('returns h264 args for h264 codec', () => {
    const args = buildVideoCodecArgs('h264')
    expect(args).toContain('-c:v')
    expect(args).toContain('libx264')
    expect(args).toContain('-preset')
    expect(args).toContain('fast')
    expect(args).toContain('-crf')
    expect(args).toContain('23')
  })

  it('returns av1 args for av1 codec', () => {
    const args = buildVideoCodecArgs('av1')
    expect(args).toContain('-c:v')
    expect(args).toContain('libaom-av1')
    expect(args).toContain('-cpu-used')
    expect(args).toContain('4')
    expect(args).toContain('-b:v')
    expect(args).toContain('0')
    expect(args).toContain('-crf')
    expect(args).toContain('30')
  })

  it('h264 and av1 return different args', () => {
    const h264Args = buildVideoCodecArgs('h264')
    const av1Args = buildVideoCodecArgs('av1')
    expect(h264Args).not.toEqual(av1Args)
  })
})

describe('PlatformVariant type consistency', () => {
  const variant: PlatformVariant = {
    platform: 'tiktok',
    formatVariant: 'reels',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    codec: 'h264',
  }

  it('variant has all required fields', () => {
    expect(variant.platform).toBeDefined()
    expect(variant.formatVariant).toBeDefined()
    expect(variant.aspectRatio).toBeDefined()
    expect(variant.width).toBeDefined()
    expect(variant.height).toBeDefined()
    expect(variant.codec).toBeDefined()
  })

  it('width and height match aspect ratio', () => {
    const [w, h] = variant.aspectRatio.split(':').map(Number)
    const actualRatio = variant.width / variant.height
    const expectedRatio = w / h
    expect(actualRatio).toBeCloseTo(expectedRatio, 1)
  })
})
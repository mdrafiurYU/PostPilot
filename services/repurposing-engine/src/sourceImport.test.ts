import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@postpilot/ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@postpilot/ai')>()
  return { ...actual, chatCompletion: vi.fn() }
})

vi.mock('./db.js', () => ({
  getBrandVoiceByCreator: vi.fn(async () => null),
  getPerformanceMemoryByCreator: vi.fn(async () => null),
}))

import { chatCompletion } from '@postpilot/ai'
import { assertPublicUrl, generateSourceDrafts, stripHtml } from './sourceImport.js'

describe('stripHtml', () => {
  it('drops scripts, styles and tags', () => {
    const text = stripHtml(
      '<html><head><style>body{color:red}</style><script>alert(1)</script></head><body><h1>Hello</h1><p>World &amp; friends</p></body></html>',
    )
    expect(text).toBe('Hello World & friends')
  })
})

describe('assertPublicUrl', () => {
  it('accepts public http(s) URLs', () => {
    expect(assertPublicUrl('https://example.com/blog/post').hostname).toBe('example.com')
  })

  it.each([
    'http://localhost:3000',
    'http://127.0.0.1',
    'http://10.0.0.5',
    'http://169.254.169.254',
    'http://192.168.1.1',
    'http://metadata.google.internal',
    'file:///etc/passwd',
  ])('rejects %s', (url) => {
    expect(() => assertPublicUrl(url)).toThrow()
  })
})

describe('generateSourceDrafts', () => {
  const original = process.env.OPENROUTER_API_KEY

  afterEach(() => {
    vi.clearAllMocks()
    if (original === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = original
  })

  it('normalizes model drafts and drops invalid platforms', async () => {
    process.env.OPENROUTER_API_KEY = 'test-key'
    vi.mocked(chatCompletion).mockResolvedValueOnce({
      content: JSON.stringify({
        title: 'Imported title',
        summary: 'A summary',
        drafts: [
          { platform: 'tiktok', caption: ' Hello ', hashtags: ['#one', 'two'] },
          { platform: 'not-a-platform', caption: 'Nope' },
          { platform: 'linkedin', caption: '', hashtags: [] },
        ],
      }),
      model: 'test/model',
    })

    const result = await generateSourceDrafts({ text: 'Source text', creatorId: 'creator-1' })

    expect(result.title).toBe('Imported title')
    expect(result.summary).toBe('A summary')
    expect(result.drafts).toEqual([
      { platform: 'tiktok', caption: 'Hello', hashtags: ['one', 'two'] },
    ])
  })

  it('throws when no usable drafts remain', async () => {
    process.env.OPENROUTER_API_KEY = 'test-key'
    vi.mocked(chatCompletion).mockResolvedValueOnce({
      content: JSON.stringify({ drafts: [{ platform: 'nope', caption: 'x' }] }),
      model: 'test/model',
    })

    await expect(
      generateSourceDrafts({ text: 'Source text', creatorId: 'creator-1' }),
    ).rejects.toThrow(/usable drafts/i)
  })
})

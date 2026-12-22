import { describe, expect, it, vi } from 'vitest'
import { chatCompletion, OpenRouterError, parseJsonObject } from './index.js'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const okBody = {
  model: 'test/model',
  choices: [{ message: { content: ' hello ' } }],
  usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14, cost: 0.001 },
}

describe('chatCompletion', () => {
  it('returns content and usage', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(okBody))
    const onUsage = vi.fn()

    const result = await chatCompletion([{ role: 'user', content: 'hi' }], {
      apiKey: 'key',
      fetchImpl,
      onUsage,
    })

    expect(result.content).toBe('hello')
    expect(result.usage).toEqual({
      promptTokens: 10,
      completionTokens: 4,
      totalTokens: 14,
      cost: 0.001,
    })
    expect(onUsage).toHaveBeenCalledOnce()
  })

  it('throws without an API key', async () => {
    const previous = process.env.OPENROUTER_API_KEY
    delete process.env.OPENROUTER_API_KEY

    await expect(
      chatCompletion([{ role: 'user', content: 'hi' }], { fetchImpl: vi.fn() }),
    ).rejects.toBeInstanceOf(OpenRouterError)

    if (previous !== undefined) process.env.OPENROUTER_API_KEY = previous
  })

  it('retries a 429 and then succeeds', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'rate limited' }, 429))
      .mockResolvedValueOnce(jsonResponse(okBody))
    const onRetry = vi.fn()

    const result = await chatCompletion([{ role: 'user', content: 'hi' }], {
      apiKey: 'key',
      fetchImpl,
      onRetry,
      maxRetries: 1,
    })

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(onRetry).toHaveBeenCalledOnce()
    expect(result.content).toBe('hello')
  })

  it('falls back to the next model on 404', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse(okBody))

    const result = await chatCompletion([{ role: 'user', content: 'hi' }], {
      apiKey: 'key',
      fetchImpl,
      model: 'missing/model',
      fallbackModels: ['test/model'],
    })

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(result.content).toBe('hello')
  })

  it('does not retry auth errors', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'unauthorized' }, 401))

    await expect(
      chatCompletion([{ role: 'user', content: 'hi' }], {
        apiKey: 'bad',
        fetchImpl,
        maxRetries: 3,
      }),
    ).rejects.toMatchObject({ status: 401 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('returns tool calls even when content is empty', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        model: 'test/model',
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'get_dashboard', arguments: '{"range":"30d"}' },
                },
              ],
            },
          },
        ],
      }),
    )

    const result = await chatCompletion([{ role: 'user', content: 'how am I doing?' }], {
      apiKey: 'key',
      fetchImpl,
    })

    expect(result.content).toBe('')
    expect(result.toolCalls).toEqual([
      { id: 'call_1', name: 'get_dashboard', arguments: '{"range":"30d"}' },
    ])
  })

  it('sends tool definitions in the request body', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(okBody))

    await chatCompletion([{ role: 'user', content: 'hi' }], {
      apiKey: 'key',
      fetchImpl,
      tools: [
        {
          name: 'get_dashboard',
          description: 'Get aggregated analytics',
          parameters: { type: 'object', properties: {} },
        },
      ],
    })

    const body = JSON.parse(fetchImpl.mock.calls[0][1]?.body as string)
    expect(body.tools[0].function.name).toBe('get_dashboard')
    expect(body.tool_choice).toBe('auto')
  })
})

describe('parseJsonObject', () => {
  it('strips markdown fences', () => {
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 })
  })

  it('extracts an object from surrounding prose', () => {
    expect(parseJsonObject('Here you go: {"a":2} hope that helps')).toEqual({ a: 2 })
  })

  it('runs the validator', () => {
    expect(() =>
      parseJsonObject('{"a":1}', () => {
        throw new Error('bad shape')
      }),
    ).toThrow('bad shape')
  })

  it('throws on invalid JSON', () => {
    expect(() => parseJsonObject('not json')).toThrow(OpenRouterError)
  })
})

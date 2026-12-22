// @postpilot/ai — shared OpenRouter chat client.
//
// Adds the production concerns the services need: request timeouts, retries
// with backoff, model fallbacks and normalized usage reporting.

export interface ToolCall {
  id: string
  name: string
  arguments: string
}

export interface AssistantToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  /** Set on `tool` messages to match the assistant's tool call. */
  tool_call_id?: string
  /** Set on assistant messages that requested tools. */
  tool_calls?: AssistantToolCall[]
}

export interface ToolDefinition {
  name: string
  description: string
  /** JSON schema for the tool arguments. */
  parameters: Record<string, unknown>
}

export interface OpenRouterUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  /** Cost in credits, when the upstream provider reports it. */
  cost?: number
}

export interface ChatCompletionResult {
  content: string
  model: string
  usage?: OpenRouterUsage
  toolCalls?: ToolCall[]
}

export interface RetryInfo {
  model: string
  attempt: number
  status?: number
  error: string
}

export interface ChatCompletionOptions {
  apiKey?: string
  baseUrl?: string
  model?: string
  fallbackModels?: string[]
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
  maxRetries?: number
  tools?: ToolDefinition[]
  toolChoice?: 'auto' | 'none'
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onUsage?: (usage: OpenRouterUsage, model: string) => void
  onRetry?: (info: RetryInfo) => void
}

export class OpenRouterError extends Error {
  readonly status?: number
  readonly body?: string
  readonly model?: string

  constructor(message: string, options: { status?: number; body?: string; model?: string } = {}) {
    super(message)
    this.name = 'OpenRouterError'
    this.status = options.status
    this.body = options.body
    this.model = options.model
  }
}

interface OpenRouterResponse {
  model?: string
  choices?: Array<{
    message?: {
      content?: string | null
      tool_calls?: Array<{
        id: string
        type?: string
        function?: { name?: string; arguments?: string }
      }>
    }
  }>
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
    cost?: number
  }
}

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1'
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl:free'
const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_MAX_RETRIES = 2

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function backoffMs(attempt: number): number {
  return Math.min(500 * 2 ** attempt, 4000)
}

function resolveModels(options: ChatCompletionOptions): string[] {
  const primary = options.model ?? process.env.OPENROUTER_MODEL ?? DEFAULT_MODEL
  const fromEnv = (process.env.OPENROUTER_FALLBACK_MODELS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const fallbacks = options.fallbackModels ?? fromEnv
  return [...new Set([primary, ...fallbacks])]
}

function isRetryable(status?: number): boolean {
  return status == null || status === 429 || status >= 500
}

async function requestOnce(
  model: string,
  messages: ChatMessage[],
  apiKey: string,
  options: ChatCompletionOptions,
): Promise<ChatCompletionResult> {
  const baseUrl = (options.baseUrl ?? process.env.OPENROUTER_BASE_URL ?? DEFAULT_BASE_URL).replace(
    /\/$/,
    '',
  )
  const timeoutMs =
    options.timeoutMs ?? Number(process.env.OPENROUTER_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS)
  const fetchImpl = options.fetchImpl ?? fetch

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onExternalAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onExternalAbort, { once: true })

  try {
    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        ...(options.maxTokens != null ? { max_tokens: options.maxTokens } : {}),
        ...(options.temperature != null ? { temperature: options.temperature } : {}),
        ...(options.tools?.length
          ? {
              tools: options.tools.map((tool) => ({
                type: 'function',
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters,
                },
              })),
              tool_choice: options.toolChoice ?? 'auto',
            }
          : {}),
      }),
      signal: controller.signal,
    })

    const text = await response.text()
    if (!response.ok) {
      throw new OpenRouterError(`OpenRouter ${response.status}: ${text.slice(0, 300)}`, {
        status: response.status,
        body: text,
        model,
      })
    }

    let data: OpenRouterResponse
    try {
      data = JSON.parse(text) as OpenRouterResponse
    } catch {
      throw new OpenRouterError('OpenRouter returned a non-JSON response', { body: text, model })
    }

    const message = data.choices?.[0]?.message
    const content = message?.content?.trim() ?? ''
    const toolCalls: ToolCall[] = (message?.tool_calls ?? []).flatMap((call) =>
      call.function?.name
        ? [
            {
              id: call.id,
              name: call.function.name,
              arguments: call.function.arguments ?? '{}',
            },
          ]
        : [],
    )

    if (!content && toolCalls.length === 0) {
      throw new OpenRouterError('OpenRouter returned an empty response', { body: text, model })
    }

    const usage: OpenRouterUsage | undefined = data.usage
      ? {
          promptTokens: data.usage.prompt_tokens ?? 0,
          completionTokens: data.usage.completion_tokens ?? 0,
          totalTokens: data.usage.total_tokens ?? 0,
          ...(data.usage.cost != null ? { cost: data.usage.cost } : {}),
        }
      : undefined

    if (usage) options.onUsage?.(usage, data.model ?? model)

    return {
      content,
      model: data.model ?? model,
      usage,
      ...(toolCalls.length ? { toolCalls } : {}),
    }
  } catch (error) {
    if (error instanceof OpenRouterError) throw error
    if (controller.signal.aborted) {
      throw new OpenRouterError(`OpenRouter request timed out after ${timeoutMs}ms`, { model })
    }
    throw new OpenRouterError(error instanceof Error ? error.message : String(error), { model })
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onExternalAbort)
  }
}

/**
 * Calls OpenRouter chat completions with retries and model fallbacks.
 * Throws OpenRouterError when every model/attempt fails.
 */
export async function chatCompletion(
  messages: ChatMessage[],
  options: ChatCompletionOptions = {},
): Promise<ChatCompletionResult> {
  const apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new OpenRouterError('OPENROUTER_API_KEY is not set')

  const models = resolveModels(options)
  const maxRetries =
    options.maxRetries ?? Number(process.env.OPENROUTER_MAX_RETRIES ?? DEFAULT_MAX_RETRIES)
  let lastError: OpenRouterError | undefined

  for (const model of models) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await requestOnce(model, messages, apiKey, options)
      } catch (error) {
        const openRouterError =
          error instanceof OpenRouterError
            ? error
            : new OpenRouterError(error instanceof Error ? error.message : String(error), {
                model,
              })
        lastError = openRouterError

        // Auth / billing problems won't be fixed by another model or retry.
        if (
          openRouterError.status === 401 ||
          openRouterError.status === 402 ||
          openRouterError.status === 403
        ) {
          throw openRouterError
        }

        if (!isRetryable(openRouterError.status) || attempt === maxRetries) break

        options.onRetry?.({
          model,
          attempt: attempt + 1,
          status: openRouterError.status,
          error: openRouterError.message,
        })
        await sleep(backoffMs(attempt))
      }
    }
  }

  throw lastError ?? new OpenRouterError('OpenRouter request failed')
}

/**
 * Parses a JSON object from a model response, tolerating markdown fences and
 * leading/trailing prose. Optionally validates the parsed value.
 */
export function parseJsonObject<T>(
  content: string,
  validate?: (value: unknown) => T,
): T {
  const cleaned = content
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()

  const candidates = [cleaned]
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1))

  let parsed: unknown
  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate)
      break
    } catch {
      // try the next candidate
    }
  }

  if (parsed === undefined) {
    throw new OpenRouterError(`Model did not return valid JSON: ${cleaned.slice(0, 200)}`)
  }

  return validate ? validate(parsed) : (parsed as T)
}

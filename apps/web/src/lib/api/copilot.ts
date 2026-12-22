import { apiClient } from '@/lib/apiClient'

export interface CopilotToolCall {
  name: string
  arguments: string
  result: unknown
}

export interface CopilotResponse {
  answer: string
  toolCalls: CopilotToolCall[]
  model: string
  usage?: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
    cost?: number
  }
}

export async function askCopilot(input: {
  question: string
  rangeDays: number
}): Promise<CopilotResponse> {
  const { data } = await apiClient.post<CopilotResponse>('/analytics/copilot', {
    question: input.question,
    range_days: input.rangeDays,
  })
  return data
}

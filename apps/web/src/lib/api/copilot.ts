import { apiClient } from '@/lib/apiClient'

export interface CopilotToolCall {
  name: string
  arguments: string
  result: unknown
}

export interface CopilotAction {
  id: string
  name: string
  arguments: string
  summary: string
}

interface CopilotBase {
  threadId: string
  toolCalls: CopilotToolCall[]
  model?: string
  usage?: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
    cost?: number
  }
}

export interface CopilotCompleted extends CopilotBase {
  status: 'completed'
  answer: string
}

export interface CopilotApprovalRequired extends CopilotBase {
  status: 'approval_required'
  pendingAction: CopilotAction
}

export type CopilotResponse = CopilotCompleted | CopilotApprovalRequired

export async function askCopilot(input: {
  question: string
  rangeDays: number
  timezone: string
}): Promise<CopilotResponse> {
  const { data } = await apiClient.post<CopilotResponse>('/analytics/copilot', {
    question: input.question,
    range_days: input.rangeDays,
    timezone: input.timezone,
  })
  return data
}

export async function approveCopilot(input: {
  threadId: string
  approved: boolean
}): Promise<CopilotResponse> {
  const { data } = await apiClient.post<CopilotResponse>('/analytics/copilot/approve', {
    thread_id: input.threadId,
    approved: input.approved,
  })
  return data
}

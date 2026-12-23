import { apiClient } from '@/lib/apiClient'

export interface AutopilotItem {
  id?: string
  scheduled_at: string
  channel_id: string
  channel_label: string
  asset_id: string | null
  asset_filename: string | null
  caption: string
}

export interface AutopilotResponse {
  threadId: string
  planId: string
  status: 'completed' | 'approval_required'
  items?: AutopilotItem[]
  answer?: string
  scheduledPostIds?: string[]
  costUsd?: number
}

export async function createAutopilotPlan(input: {
  goal: string
  cadencePerWeek: number
  startDate: string
  endDate: string
  timezone: string
}): Promise<AutopilotResponse> {
  const { data } = await apiClient.post<AutopilotResponse>('/analytics/autopilot/plan', {
    goal: input.goal,
    cadence_per_week: input.cadencePerWeek,
    start_date: input.startDate,
    end_date: input.endDate,
    timezone: input.timezone,
  })
  return data
}

export async function approveAutopilotPlan(input: {
  threadId: string
  planId: string
  approved: boolean
}): Promise<AutopilotResponse> {
  const { data } = await apiClient.post<AutopilotResponse>('/analytics/autopilot/approve', {
    thread_id: input.threadId,
    plan_id: input.planId,
    approved: input.approved,
  })
  return data
}

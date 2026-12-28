import { apiClient } from '@/lib/apiClient'

export interface Workspace {
  id: string
  name: string
  owner_id: string
  role: string
  member_count: number
  created_at: string
}

export interface WorkspaceMember {
  user_id: string
  email: string
  name: string | null
  role: string
  created_at: string
}

export interface WorkspaceInvite {
  id: string
  workspace_id: string
  email: string
  role: string
  token: string
  status: string
  created_at: string
  expires_at: string
}

export interface ApprovalRequest {
  id: string
  creator_id: string
  workspace_id: string | null
  resource_type: string
  resource_id: string
  title: string
  caption: string | null
  platform: string | null
  scheduled_at: string | null
  status: 'pending' | 'approved' | 'changes_requested' | 'withdrawn'
  token: string
  feedback: string | null
  created_at: string
  responded_at: string | null
}

export interface ApprovalPreview {
  url: string
  media_type: 'video' | 'image'
  format: string
  filename: string
}

export interface PublicApproval {
  title: string
  caption: string | null
  platform: string | null
  scheduled_at: string | null
  status: 'pending' | 'approved' | 'changes_requested'
  feedback: string | null
  created_at: string
  responded_at: string | null
}

export const workspacesKeys = {
  all: ['workspaces'] as const,
  members: (workspaceId: string) => ['workspaces', workspaceId, 'members'] as const,
  approvals: ['approvals'] as const,
}

export async function getWorkspaces(): Promise<Workspace[]> {
  const res = await apiClient.get<Workspace[]>('/workspaces')
  return res.data
}

export async function createWorkspace(name: string): Promise<Workspace> {
  const res = await apiClient.post<Workspace>('/workspaces', { name })
  return res.data
}

export async function getWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  const res = await apiClient.get<WorkspaceMember[]>(`/workspaces/${workspaceId}/members`)
  return res.data
}

export async function inviteToWorkspace(
  workspaceId: string,
  email: string,
  role: string,
): Promise<WorkspaceInvite> {
  const res = await apiClient.post<WorkspaceInvite>(`/workspaces/${workspaceId}/invites`, {
    email,
    role,
  })
  return res.data
}

export async function getWorkspaceInvite(token: string): Promise<{
  workspace_id: string
  workspace_name: string
  email: string
  role: string
  status: string
  expires_at: string
}> {
  const res = await apiClient.get(`/workspaces/invites/${token}`)
  return res.data
}

export async function acceptWorkspaceInvite(token: string): Promise<{ workspace_id: string }> {
  const res = await apiClient.post<{ workspace_id: string }>(`/workspaces/invites/${token}/accept`)
  return res.data
}

export async function createApprovalRequest(input: {
  workspaceId?: string | null
  resourceType: string
  resourceId: string
  title: string
  caption?: string | null
  platform?: string | null
  scheduledAt?: string | null
}): Promise<ApprovalRequest> {
  const res = await apiClient.post<ApprovalRequest>('/approvals', {
    workspace_id: input.workspaceId ?? undefined,
    resource_type: input.resourceType,
    resource_id: input.resourceId,
    title: input.title,
    caption: input.caption ?? undefined,
    platform: input.platform ?? undefined,
    scheduled_at: input.scheduledAt ?? undefined,
  })
  return res.data
}

export async function getApprovals(): Promise<ApprovalRequest[]> {
  const res = await apiClient.get<ApprovalRequest[]>('/approvals')
  return res.data
}

export async function withdrawApproval(id: string): Promise<ApprovalRequest> {
  const res = await apiClient.post<ApprovalRequest>(`/approvals/${id}/withdraw`)
  return res.data
}

export async function getApprovalPreview(token: string): Promise<ApprovalPreview> {
  const res = await apiClient.get<ApprovalPreview>(`/public/media/approvals/${token}`)
  return res.data
}

export async function getPublicApproval(token: string): Promise<PublicApproval> {
  const res = await apiClient.get<PublicApproval>(`/public/approvals/${token}`)
  return res.data
}

export async function respondToPublicApproval(
  token: string,
  status: 'approved' | 'changes_requested',
  feedback?: string,
): Promise<{ status: string; feedback: string | null; responded_at: string }> {
  const res = await apiClient.post(`/public/approvals/${token}/respond`, { status, feedback })
  return res.data
}

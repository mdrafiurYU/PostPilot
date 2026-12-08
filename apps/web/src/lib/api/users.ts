import { apiClient } from '@/lib/apiClient'
import type { UserProfile } from '@/types'

export const usersKeys = {
  profile: (id: string) => ['users', id] as const,
}

export async function getProfile(id: string): Promise<UserProfile> {
  const res = await apiClient.get<UserProfile>(`/auth/users/${id}`)
  return res.data
}

export async function updateProfile(
  id: string,
  data: { name?: string; avatar_url?: string | null }
): Promise<UserProfile> {
  const res = await apiClient.patch<UserProfile>(`/auth/users/${id}`, data)
  return res.data
}

export async function changeEmail(
  id: string,
  data: { new_email: string; current_password: string }
): Promise<UserProfile> {
  const res = await apiClient.post<UserProfile>(`/auth/users/${id}/email`, data)
  return res.data
}

export async function deleteAccount(id: string, password: string): Promise<void> {
  await apiClient.delete(`/auth/users/${id}`, { data: { password } })
}

export async function changePassword(
  id: string,
  data: { current_password: string; new_password: string }
): Promise<void> {
  await apiClient.post(`/auth/users/${id}/password`, data)
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  const res = await apiClient.post<{ message: string }>('/auth/forgot-password', { email })
  return res.data
}

export async function resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
  const res = await apiClient.post<{ message: string }>('/auth/reset-password', {
    token,
    new_password: newPassword,
  })
  return res.data
}

export async function verifyEmail(token: string): Promise<{ verified: boolean }> {
  const res = await apiClient.post<{ verified: boolean }>('/auth/verify-email', { token })
  return res.data
}

export async function resendVerification(email: string): Promise<{ message: string }> {
  const res = await apiClient.post<{ message: string }>('/auth/resend-verification', { email })
  return res.data
}

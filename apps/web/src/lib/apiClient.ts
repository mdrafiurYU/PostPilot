import axios from 'axios'
import { getSession } from 'next-auth/react'

export const apiClient = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000',
})

// Cache the session access token to avoid a /api/auth/session round trip on
// every API call. Cleared whenever the API answers 401.
const TOKEN_TTL_MS = 5 * 60 * 1000
let cachedToken: { token: string; expiresAt: number } | null = null

async function getAccessToken(): Promise<string | undefined> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token
  }
  const session = await getSession()
  const token = session?.accessToken as string | undefined
  if (token) {
    cachedToken = { token, expiresAt: Date.now() + TOKEN_TTL_MS }
  }
  return token
}

function clearCachedToken(): void {
  cachedToken = null
}

/** Exposed for tests and sign-out flows. */
export function clearAccessTokenCache(): void {
  clearCachedToken()
}

apiClient.interceptors.request.use(async (config) => {
  const token = await getAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

apiClient.interceptors.response.use(
  (res) => res,
  async (error) => {
    if (error.response?.status === 401) {
      clearCachedToken()
      // NextAuth signOut will clear the session and redirect to login
      await fetch('/api/auth/signout', { method: 'POST' })
      window.location.href = '/login'
    } else if (error.response?.status === 429) {
      console.warn('Too many requests')
    }
    return Promise.reject(error)
  },
)

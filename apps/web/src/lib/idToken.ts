// Fetches and caches Google-signed ID tokens for calling the private
// auth-service from the Next.js server. No-op outside Cloud Run.

const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000

interface CachedToken {
  token: string
  expiresAt: number
}

const cache = new Map<string, CachedToken>()

function decodeExpiry(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    return typeof payload.exp === 'number' ? payload.exp * 1000 : Date.now() + 50 * 60 * 1000
  } catch {
    return Date.now() + 50 * 60 * 1000
  }
}

export async function getIdToken(audience: string): Promise<string | null> {
  if (!process.env.K_SERVICE) return null

  const cached = cache.get(audience)
  if (cached && cached.expiresAt - Date.now() > TOKEN_REFRESH_MARGIN_MS) {
    return cached.token
  }

  const url = new URL(
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity',
  )
  url.searchParams.set('audience', audience)
  url.searchParams.set('format', 'full')

  const res = await fetch(url, { headers: { 'Metadata-Flavor': 'Google' } })
  if (!res.ok) {
    throw new Error(`ID token request failed (${res.status}) for ${audience}`)
  }

  const token = (await res.text()).trim()
  cache.set(audience, { token, expiresAt: decodeExpiry(token) })
  return token
}

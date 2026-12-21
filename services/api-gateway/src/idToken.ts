// Fetches and caches Google-signed ID tokens for calling private Cloud Run
// services. Tokens come from the metadata server and are valid for ~1 hour.

const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000
const TOKEN_REFRESH_INTERVAL_MS = 30 * 60 * 1000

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

export function isRunningOnCloudRun(): boolean {
  return Boolean(process.env.K_SERVICE)
}

async function fetchIdToken(audience: string): Promise<string> {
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

/** Returns an ID token for the audience, or null outside Cloud Run. */
export async function getIdToken(audience: string): Promise<string | null> {
  if (!isRunningOnCloudRun()) return null

  const cached = cache.get(audience)
  if (cached && cached.expiresAt - Date.now() > TOKEN_REFRESH_MARGIN_MS) {
    return cached.token
  }
  return fetchIdToken(audience)
}

/** Warm the cache and refresh it periodically. No-op outside Cloud Run. */
export function primeIdTokens(audiences: string[]): void {
  if (!isRunningOnCloudRun()) return

  const refresh = () => {
    for (const audience of new Set(audiences)) {
      void getIdToken(audience).catch(() => undefined)
    }
  }

  refresh()
  setInterval(refresh, TOKEN_REFRESH_INTERVAL_MS).unref()
}

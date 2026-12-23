// Calls the public API gateway on behalf of an authenticated user.

export async function callGateway(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: Record<string, unknown> | undefined,
  authorization: string,
): Promise<unknown> {
  const baseUrl = process.env.API_GATEWAY_URL
  if (!baseUrl) throw new Error('API_GATEWAY_URL is not configured')
  if (!authorization) throw new Error('Missing user authorization for this action')

  const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: authorization,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  })

  const text = await response.text()
  if (!response.ok) {
    throw new Error(`Action failed (${response.status}): ${text.slice(0, 300)}`)
  }
  return text ? JSON.parse(text) : null
}

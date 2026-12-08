import { test, expect } from '@playwright/test'

/**
 * Full-stack E2E: runs against the docker compose stack (web + API gateway +
 * services + Postgres/Redis). Gated because it needs the whole backend.
 *
 *   docker compose up -d
 *   E2E_FULL_STACK=1 pnpm --filter @postpilot/web run e2e
 */
const API = process.env.E2E_API_URL ?? 'http://localhost:3000'
const runFull = process.env.E2E_FULL_STACK === '1'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

test.describe('full stack flow', () => {
  test.skip(!runFull, 'Set E2E_FULL_STACK=1 with the docker compose stack running')

  test('signup → login → upload → calendar → compose', async ({ page, request }) => {
    const email = `e2e-${Date.now()}@example.com`
    const password = 'e2e-password-123'

    // 1. Create a real account through the API gateway.
    const signup = await request.post(`${API}/auth/signup`, {
      data: { email, password, name: 'E2E User' },
    })
    expect(signup.ok()).toBeTruthy()

    // 2. Sign in through the UI (NextAuth credentials provider).
    await page.goto('/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: /^sign in$/i }).click()
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 })

    // 3. Upload an asset and wait for it to appear in the list.
    await page.goto('/assets')
    await page.locator('input[type="file"]').setInputFiles({
      name: 'e2e.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    })
    await expect(page.getByRole('link', { name: /e2e\.png/ })).toBeVisible({ timeout: 30_000 })

    // 4. The calendar loads with its filters.
    await page.goto('/calendar')
    await expect(page.getByLabel('Filter by platform')).toBeVisible()

    // 5. Compose renders and offers the uploaded asset.
    await page.goto('/compose')
    await expect(page.getByRole('heading', { name: 'Compose' })).toBeVisible()
    await expect(page.getByLabel('Select Asset')).toBeVisible({ timeout: 20_000 })
  })
})

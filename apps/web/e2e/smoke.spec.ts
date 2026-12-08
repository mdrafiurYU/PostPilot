import { test, expect } from '@playwright/test'

test('landing page renders and links to login', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Upload Once')
  await expect(page.getByRole('link', { name: 'Login' })).toBeVisible()
  await expect(page.getByRole('link', { name: /start creating now/i })).toBeVisible()
})

test('protected pages redirect to login when signed out', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login/)
})

test('login page links to signup and password recovery', async ({ page }) => {
  await page.goto('/login')

  await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /create one/i })).toHaveAttribute(
    'href',
    '/signup',
  )
  await expect(page.getByRole('link', { name: /forgot password/i })).toHaveAttribute(
    'href',
    '/forgot-password',
  )
})

test('signup and recovery pages render', async ({ page }) => {
  await page.goto('/signup')
  await expect(page.getByRole('heading', { name: /create your postpilot account/i })).toBeVisible()

  await page.goto('/forgot-password')
  await expect(page.getByRole('heading', { name: /forgot your password/i })).toBeVisible()

  await page.goto('/reset-password')
  await expect(page.getByText(/reset link is invalid/i)).toBeVisible()
})

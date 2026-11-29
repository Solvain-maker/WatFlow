import { expect, test } from '@playwright/test'

async function signInDemo(page: import('@playwright/test').Page) {
  await page.goto('/login/client')
  await page.locator('input[type="email"]').fill('demo@dlww.ma')
  await page.locator('input[type="password"]').fill('Demo123!')
  await page.locator('button.login-submit').click()
  await expect(page).toHaveURL(/\/app\/dashboard$/)
}

test('public language switch updates the document language and direction', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.getByRole('button', { name: /français|passer au français/i }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
})

test('demo owner can reach equipment and recover from an alerts network failure', async ({ page }) => {
  await signInDemo(page)
  await page.goto('/app/equipment')
  await expect(page.getByRole('heading', { name: /إدارة المعدات|gestion des équipements/i })).toBeVisible()

  await page.route('**/api/alerts?source=active', route => route.abort('failed'))
  await page.goto('/app/alerts')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.unroute('**/api/alerts?source=active')
  await page.getByRole('button', { name: /إعادة المحاولة|réessayer/i }).click()
  await expect(page.getByText(/جارٍ تحميل التنبيهات|chargement des alertes/i)).toBeHidden()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('mobile public page and authenticated dashboard have no horizontal overflow', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile viewport project only')
  await page.goto('/')
  const publicOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(publicOverflow).toBe(false)
  await signInDemo(page)
  const dashboardOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(dashboardOverflow).toBe(false)
})

test('visible buttons have an accessible name', async ({ page }) => {
  await page.goto('/')
  const unnamedButtons = await page.locator('button:visible').evaluateAll(buttons => buttons
    .filter(button => !button.getAttribute('aria-label') && !button.getAttribute('title') && !button.textContent?.trim() && !button.querySelector('img[alt]:not([alt=""])'))
    .map(button => button.outerHTML))
  expect(unnamedButtons).toEqual([])
})

import { Page } from 'playwright'

export async function loginToApp(page: Page, baseUrl: string, email: string, password: string): Promise<void> {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle', timeout: 30000 })

  const emailSelectors = ['input[type="email"]', 'input[name="email"]', 'input[id="email"]', 'input[placeholder*="email" i]']
  const passwordSelectors = ['input[type="password"]', 'input[name="password"]', 'input[id="password"]']
  const submitSelectors = ['button[type="submit"]', 'button:has-text("Sign in")', 'button:has-text("Log in")', 'button:has-text("Login")', 'button:has-text("Continue")', 'button:has-text("Next")']

  // Fill email
  let emailEl: any = null
  for (const sel of emailSelectors) {
    const el = page.locator(sel).first()
    if (await el.isVisible({ timeout: 3000 }).catch(() => false)) {
      await el.fill(email)
      emailEl = el
      break
    }
  }
  if (!emailEl) throw new Error('Could not find email input on login page')

  // Check if password is immediately visible (single-step form)
  let passwordEl: any = null
  for (const sel of passwordSelectors) {
    const el = page.locator(sel).first()
    if (await el.isVisible({ timeout: 1500 }).catch(() => false)) {
      passwordEl = el
      break
    }
  }

  // Two-step login: password not visible yet — click Continue/Next first
  if (!passwordEl) {
    let clicked = false
    for (const sel of submitSelectors) {
      const el = page.locator(sel).first()
      if (await el.isVisible({ timeout: 2000 }).catch(() => false)) {
        await el.click()
        clicked = true
        break
      }
    }
    if (!clicked) throw new Error('Could not find submit button for email step')

    // Wait for password field to appear
    for (const sel of passwordSelectors) {
      const el = page.locator(sel).first()
      if (await el.isVisible({ timeout: 8000 }).catch(() => false)) {
        passwordEl = el
        break
      }
    }
    if (!passwordEl) throw new Error('Password field did not appear after email step')
  }

  await passwordEl.fill(password)

  // Click final submit
  let submitted = false
  for (const sel of submitSelectors) {
    const el = page.locator(sel).first()
    if (await el.isVisible({ timeout: 2000 }).catch(() => false)) {
      await el.click()
      submitted = true
      break
    }
  }
  if (!submitted) throw new Error('Could not find submit button on password step')

  // Wait for navigation away from login — allow OAuth redirects
  await page.waitForURL(
    url => !url.pathname.startsWith('/login') && !url.pathname.startsWith('/auth/signin'),
    { timeout: 20000 }
  ).catch(() => {
    const current = page.url()
    if (current.includes('/login') || current.includes('/auth/signin')) {
      throw new Error(`Login failed — still on auth page after submit (${current}). Check credentials.`)
    }
    // Might be on an intermediate OAuth page — let it settle
  })

  // Let post-login redirect settle fully
  await page.waitForLoadState('networkidle').catch(() => {})
}

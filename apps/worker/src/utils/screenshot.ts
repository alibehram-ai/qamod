import { Page } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'

export const SCREENSHOT_DIR =
  process.env.SCREENSHOT_DIR || path.join(__dirname, '../../../portal/public/screenshots')

export async function saveScreenshot(page: Page, prefix: string, label: string): Promise<string> {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  }
  const slug = label.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').slice(0, 30)
  const filename = `${prefix}-${slug}-${crypto.randomBytes(3).toString('hex')}.png`
  const filepath = path.join(SCREENSHOT_DIR, filename)
  await page.screenshot({ path: filepath, fullPage: false })
  return `/screenshots/${filename}`
}

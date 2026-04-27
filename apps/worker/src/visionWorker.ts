import { Worker, Job } from 'bullmq'
import IORedis from 'ioredis'
import { PrismaClient } from '@prisma/client'
import { chromium, Browser, BrowserContext, Page } from 'playwright'
import Anthropic from '@anthropic-ai/sdk'
import * as fs from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'
import { loginToApp } from './utils/auth'

const prisma = new PrismaClient()
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const connection = new IORedis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  maxRetriesPerRequest: null,
})

const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || path.join(__dirname, '../../portal/public/screenshots')
const MAX_STEPS = 20

interface VisionJobData {
  visionRunId: string
  goal: string
  baseUrl: string
  authEmail?: string
  authPassword?: string
  maxSteps?: number
  recordVideo?: boolean
}

async function saveScreenshotBuffer(buffer: Buffer, runId: string, order: number): Promise<string> {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  }
  const filename = `vision-${runId}-step-${order}-${crypto.randomBytes(4).toString('hex')}.png`
  const filepath = path.join(SCREENSHOT_DIR, filename)
  fs.writeFileSync(filepath, buffer)
  return `/screenshots/${filename}`
}

async function executeVisionAction(page: Page, action: any, baseUrl: string): Promise<void> {
  switch (action.action) {
    case 'navigate': {
      const url = action.url?.startsWith('http') ? action.url : `${baseUrl}${action.url || ''}`
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 })
      break
    }
    case 'click': {
      if (!action.selector) throw new Error('click requires a selector')
      await page.locator(action.selector).first().click({ timeout: 10000 })
      break
    }
    case 'fill': {
      if (!action.selector) throw new Error('fill requires a selector')
      await page.locator(action.selector).first().fill(action.value || '', { timeout: 10000 })
      break
    }
    case 'scroll': {
      await page.evaluate(() => window.scrollBy(0, 400))
      break
    }
    case 'wait': {
      await page.waitForTimeout(2000)
      break
    }
  }
}

async function runVisionLoop(
  page: Page,
  goal: string,
  baseUrl: string,
  visionRunId: string,
  authEmail?: string,
  authPassword?: string,
  maxSteps: number = MAX_STEPS
): Promise<{ status: 'PASSED' | 'FAILED'; summary: string }> {
  const history: string[] = []

  // Log in before starting so Claude never sees a login page
  if (authEmail && authPassword) {
    await loginToApp(page, baseUrl, authEmail, authPassword)
  } else {
    await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 30000 })
  }

  for (let i = 0; i < maxSteps; i++) {
    const screenshotBuffer = await page.screenshot({ type: 'png', fullPage: false })
    const screenshotUrl = await saveScreenshotBuffer(screenshotBuffer, visionRunId, i)
    const currentUrl = page.url()

    const historyText = history.length > 0
      ? history.slice(-6).map((h, idx) => `${idx + 1}. ${h}`).join('\n')
      : 'None yet.'

    let parsed: any
    try {
      const response = await anthropic.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/png',
                data: screenshotBuffer.toString('base64'),
              },
            } as any,
            {
              type: 'text',
              text: `You are a QA automation agent. Your goal is to test a web application by interacting with it. You are already logged in.

GOAL: ${goal}

Current URL: ${currentUrl}
Step: ${i + 1} of ${maxSteps}
Recent actions:
${historyText}

Look at the screenshot. Decide the single best next action.

Return ONLY valid JSON:
{
  "reasoning": "1-2 sentences: what you see and why you chose this action",
  "status": "in_progress",
  "action": "navigate|click|fill|scroll|wait",
  "selector": "CSS selector or text=X (for click/fill only)",
  "value": "text to type (for fill only)",
  "url": "/path or full URL (for navigate only)"
}

If the goal is fully achieved, return:
{ "reasoning": "...", "status": "done", "action": "done", "message": "summary of what was verified" }

If impossible to achieve (broken page, missing element after retrying), return:
{ "reasoning": "...", "status": "failed", "action": "failed", "message": "what went wrong" }

IMPORTANT:
- Prefer text-based selectors: text=Submit, button:has-text('Continue')
- If page shows a spinner/skeleton, use wait
- If you cannot see the target element, try scroll first
- Do not repeat the same failed action twice`,
            },
          ],
        }],
      })

      const text = response.content[0].type === 'text' ? response.content[0].text : ''
      const jsonMatch = text.match(/\{[\s\S]*?\}/)
      parsed = JSON.parse(jsonMatch?.[0] || '{}')
    } catch (err: any) {
      parsed = {
        status: 'in_progress',
        action: 'wait',
        reasoning: `Parse error: ${err.message}. Waiting before retry.`,
      }
    }

    // Save step
    await prisma.visionStep.create({
      data: {
        visionRunId,
        order: i,
        reasoning: parsed.reasoning || '',
        action: parsed.action || 'wait',
        selector: parsed.selector || null,
        value: parsed.value || null,
        url: parsed.url || null,
        currentUrl,
        screenshotUrl,
      },
    })

    history.push(`${parsed.action}: ${parsed.reasoning?.slice(0, 120) || ''}`)

    if (parsed.status === 'done') {
      return { status: 'PASSED', summary: parsed.message || 'Goal achieved.' }
    }
    if (parsed.status === 'failed') {
      return { status: 'FAILED', summary: parsed.message || 'Agent could not achieve goal.' }
    }

    // Execute the action
    try {
      await executeVisionAction(page, parsed, baseUrl)
    } catch (err: any) {
      history.push(`  ↳ Action failed: ${err.message}`)
    }

    await page.waitForTimeout(800)
  }

  return { status: 'FAILED', summary: `Reached maximum ${maxSteps} steps without achieving goal.` }
}

const visionWorker = new Worker<VisionJobData>(
  'qa-vision-runs',
  async (job: Job<VisionJobData>) => {
    const { visionRunId, goal, baseUrl, authEmail, authPassword, maxSteps, recordVideo } = job.data
    let browser: Browser | null = null
    let context: BrowserContext | null = null

    await prisma.visionRun.update({
      where: { id: visionRunId },
      data: { status: 'RUNNING', startedAt: new Date() },
    })

    try {
      browser = await chromium.launch({ headless: true })
      context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        ignoreHTTPSErrors: true,
        ...(recordVideo ? { recordVideo: { dir: SCREENSHOT_DIR, size: { width: 1440, height: 900 } } } : {}),
      })
      const page = await context.newPage()

      const result = await runVisionLoop(page, goal, baseUrl, visionRunId, authEmail, authPassword, maxSteps)

      let videoUrl: string | undefined
      if (recordVideo) {
        // Close context to finalize the .webm file, then save it to a stable path
        await context.close()
        context = null
        const tempPath = await page.video()?.path()
        if (tempPath && fs.existsSync(tempPath)) {
          const filename = `vision-${visionRunId}-video-${crypto.randomBytes(4).toString('hex')}.webm`
          const destPath = path.join(SCREENSHOT_DIR, filename)
          fs.renameSync(tempPath, destPath)
          videoUrl = `/screenshots/${filename}`
        }
      }

      await prisma.visionRun.update({
        where: { id: visionRunId },
        data: {
          status: result.status,
          summary: result.summary,
          completedAt: new Date(),
          ...(videoUrl ? { videoUrl } : {}),
        },
      })
    } catch (err: any) {
      await prisma.visionRun.update({
        where: { id: visionRunId },
        data: { status: 'FAILED', summary: `Unexpected error: ${err.message}`, completedAt: new Date() },
      })
      throw err
    } finally {
      if (context) await context.close()
      if (browser) await browser.close()
    }
  },
  { connection, concurrency: 1 }
)

visionWorker.on('completed', (job) => {
  console.log(`[vision-worker] Run ${job.data.visionRunId} completed`)
})

visionWorker.on('failed', (job, err) => {
  console.error(`[vision-worker] Run ${job?.data?.visionRunId} failed:`, err.message)
})

console.log('[opg-qa worker] Listening for jobs on queue: qa-vision-runs')

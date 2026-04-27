import { Worker, Job } from 'bullmq'
import IORedis from 'ioredis'
import { PrismaClient } from '@prisma/client'
import { chromium, Browser, Page } from 'playwright'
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

interface WorkflowStep {
  type: 'navigate' | 'click' | 'fill' | 'wait' | 'assert' | 'screenshot' | 'select' | 'auth'
  label: string
  selector?: string
  value?: string
  url?: string
  assertion?: string
  waitMs?: number
}

interface RunJobData {
  runId: string
  workflowId: string
  environment: string
  baseUrl: string
  steps: WorkflowStep[]
  authEmail?: string
  authPassword?: string
}

async function saveScreenshot(page: Page, runId: string, stepOrder: number): Promise<string> {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  }
  const filename = `${runId}-step-${stepOrder}-${crypto.randomBytes(4).toString('hex')}.png`
  const filepath = path.join(SCREENSHOT_DIR, filename)
  await page.screenshot({ path: filepath, fullPage: false })
  return `/screenshots/${filename}`
}

// "Login" → /L\s*o\s*g\s*i\s*n/i so it matches both "Login" and "Log In"
function toFlexRegex(text: string): RegExp {
  const pattern = text.replace(/\s+/g, '').split('').join('\\s*')
  return new RegExp(pattern, 'i')
}

function makeSingleLocator(page: Page, sel: string) {
  // button:has-text('X') or a:has-text('X') → getByRole + name
  const hasTextRole = sel.match(/^(button|a|input|span|div):has-text\(['"](.+)['"]\)$/)
  if (hasTextRole) {
    const roleMap: Record<string, string> = { button: 'button', a: 'link', input: 'textbox', span: 'generic', div: 'generic' }
    const role = roleMap[hasTextRole[1]] || 'button'
    if (role === 'button') return page.getByRole('button', { name: toFlexRegex(hasTextRole[2]) })
    if (role === 'link') return page.getByRole('link', { name: toFlexRegex(hasTextRole[2]) })
  }
  // :has-text('X') without tag → getByText
  const hasTextOnly = sel.match(/^:has-text\(['"](.+)['"]\)$/)
  if (hasTextOnly) return page.getByText(toFlexRegex(hasTextOnly[1]))
  // text=X → getByText
  const textEq = sel.match(/^text=(.+)$/)
  if (textEq) return page.getByText(toFlexRegex(textEq[1].trim()))
  // role=X[name="Y"] → getByRole
  const roleAttr = sel.match(/^role=(\w+)(?:\[name=['"](.+)['"]\])?$/)
  if (roleAttr) return page.getByRole(roleAttr[1] as any, roleAttr[2] ? { name: toFlexRegex(roleAttr[2]) } : undefined)
  // Default: raw CSS/playwright selector
  return page.locator(sel)
}

function resolveLocator(page: Page, selector: string) {
  const parts = selector.split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length === 1) return makeSingleLocator(page, parts[0]).first()
  let loc = makeSingleLocator(page, parts[0])
  for (let i = 1; i < parts.length; i++) {
    loc = loc.or(makeSingleLocator(page, parts[i]))
  }
  return loc.first()
}


async function executeStep(page: Page, step: WorkflowStep, baseUrl: string): Promise<void> {
  switch (step.type) {
    case 'navigate':
      const url = step.url?.startsWith('http') ? step.url : `${baseUrl}${step.url || ''}`
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 })
      break

    case 'click':
      if (!step.selector) throw new Error('click step requires a selector')
      try {
        await resolveLocator(page, step.selector).click({ timeout: 25000 })
      } catch {
        // Throw a cleaner error showing what was visible on the page
        const visibleText = await page.evaluate(() =>
          Array.from(document.querySelectorAll('button, a, [role="button"]'))
            .map((el) => (el as HTMLElement).innerText?.trim())
            .filter(Boolean)
            .slice(0, 20)
            .join(' | ')
        )
        throw new Error(`Could not find "${step.selector}". Visible clickable elements: ${visibleText || 'none'}`)
      }
      break

    case 'fill':
      if (!step.selector) throw new Error('fill step requires a selector')
      await resolveLocator(page, step.selector).fill(step.value || '', { timeout: 15000 })
      break

    case 'select':
      if (!step.selector) throw new Error('select step requires a selector')
      await resolveLocator(page, step.selector).selectOption(step.value || '', { timeout: 15000 })
      break

    case 'wait':
      await page.waitForTimeout(step.waitMs || 1000)
      break

    case 'assert':
      if (!step.assertion) throw new Error('assert step requires an assertion')
      if (step.assertion.startsWith('text=')) {
        const text = step.assertion.replace('text=', '')
        await page.getByText(text).first().waitFor({ timeout: 25000 })
      } else if (step.assertion.startsWith('url contains ')) {
        const part = step.assertion.replace('url contains ', '')
        const currentUrl = page.url()
        if (!currentUrl.includes(part)) {
          throw new Error(`URL "${currentUrl}" does not contain "${part}"`)
        }
      } else if (step.assertion.startsWith('visible=')) {
        const selector = step.assertion.replace('visible=', '')
        await resolveLocator(page, selector).waitFor({ state: 'visible', timeout: 25000 })
      } else {
        // Generic: treat as a selector that must be visible
        await resolveLocator(page, step.assertion).waitFor({ state: 'visible', timeout: 25000 })
      }
      break

    case 'screenshot':
      // screenshot type is handled by the caller to also save the path
      break

    default:
      break
  }
}

async function generateAiSummary(runId: string, steps: any[]): Promise<string> {
  const stepSummary = steps
    .map((s) => `Step ${s.order + 1}: ${s.label} → ${s.status}${s.error ? ` (Error: ${s.error})` : ''}`)
    .join('\n')

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 512,
    messages: [
      {
        role: 'user',
        content: `You are a QA engineer reviewing automated test results. Write a concise 2-4 sentence summary of this test run. Be specific about what passed, what failed, and what the failure means from a user perspective.

Run results:
${stepSummary}`,
      },
    ],
  })

  return response.content[0].type === 'text' ? response.content[0].text : 'Run completed.'
}

const worker = new Worker<RunJobData>(
  'qa-runs',
  async (job: Job<RunJobData>) => {
    const { runId, baseUrl, steps, authEmail, authPassword } = job.data
    let browser: Browser | null = null

    // Mark run as started
    await prisma.run.update({
      where: { id: runId },
      data: { status: 'RUNNING', startedAt: new Date() },
    })

    // Fetch step records to get their IDs
    const stepRecords = await prisma.runStep.findMany({
      where: { runId },
      orderBy: { order: 'asc' },
    })

    try {
      browser = await chromium.launch({ headless: true })
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        ignoreHTTPSErrors: true,
      })
      const page = await context.newPage()

      if (authEmail && authPassword) {
        await loginToApp(page, baseUrl, authEmail, authPassword)
      }

      let allPassed = true

      for (let i = 0; i < steps.length; i++) {
        const step = steps[i]
        const record = stepRecords[i]
        if (!record) continue

        const start = Date.now()

        // Mark step as running
        await prisma.runStep.update({
          where: { id: record.id },
          data: { status: 'RUNNING' },
        })

        try {
          await executeStep(page, step, baseUrl)

          // Always capture a screenshot after each meaningful step
          let screenshotUrl: string | undefined
          if (step.type !== 'wait') {
            screenshotUrl = await saveScreenshot(page, runId, i)
          }

          await prisma.runStep.update({
            where: { id: record.id },
            data: {
              status: 'PASSED',
              screenshotUrl,
              durationMs: Date.now() - start,
            },
          })
        } catch (err: any) {
          allPassed = false
          let screenshotUrl: string | undefined
          try {
            screenshotUrl = await saveScreenshot(page, runId, i)
          } catch {}

          await prisma.runStep.update({
            where: { id: record.id },
            data: {
              status: 'FAILED',
              error: err.message || String(err),
              screenshotUrl,
              durationMs: Date.now() - start,
            },
          })

          // Mark remaining steps as skipped
          for (let j = i + 1; j < stepRecords.length; j++) {
            await prisma.runStep.update({
              where: { id: stepRecords[j].id },
              data: { status: 'SKIPPED' },
            })
          }
          break
        }
      }

      // Generate AI summary
      const finalSteps = await prisma.runStep.findMany({
        where: { runId },
        orderBy: { order: 'asc' },
      })
      const summary = await generateAiSummary(runId, finalSteps)

      await prisma.run.update({
        where: { id: runId },
        data: {
          status: allPassed ? 'PASSED' : 'FAILED',
          completedAt: new Date(),
          summary,
        },
      })
    } catch (err: any) {
      await prisma.run.update({
        where: { id: runId },
        data: {
          status: 'FAILED',
          completedAt: new Date(),
          summary: `Run failed unexpectedly: ${err.message}`,
        },
      })
      throw err
    } finally {
      if (browser) await browser.close()
    }
  },
  { connection, concurrency: 2 }
)

worker.on('completed', (job) => {
  console.log(`[worker] Run ${job.data.runId} completed`)
})

worker.on('failed', (job, err) => {
  console.error(`[worker] Run ${job?.data?.runId} failed:`, err.message)
})

console.log('[opg-qa worker] Listening for jobs on queue: qa-runs')

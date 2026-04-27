import { Worker, Job } from 'bullmq'
import IORedis from 'ioredis'
import { PrismaClient } from '@prisma/client'
import { chromium } from 'playwright'
import Anthropic from '@anthropic-ai/sdk'
import { saveScreenshot } from './utils/screenshot'

const prisma = new PrismaClient()
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const connection = new IORedis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  maxRetriesPerRequest: null,
})

interface ExploreJobData {
  explorationId: string
  url: string
  routeContext?: string
}

interface RouteEvidence {
  url: string
  consoleErrors: string[]
  failedRequests: { url: string; method: string }[]
  httpErrors: { url: string; status: number }[]
  screenshotUrl?: string
}

function normalizeUrl(href: string, base: string): string | null {
  try {
    const u = new URL(href, base)
    const b = new URL(base)
    if (u.hostname !== b.hostname) return null
    return u.origin + u.pathname
  } catch {
    return null
  }
}

async function exploreSite(explorationId: string, startUrl: string, routeContext?: string) {
  await prisma.exploration.update({ where: { id: explorationId }, data: { status: 'RUNNING' } })

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
  })

  const visited = new Set<string>()
  const queue: string[] = [startUrl]
  const results: RouteEvidence[] = []
  const MAX_ROUTES = 20

  try {
    while (queue.length > 0 && visited.size < MAX_ROUTES) {
      const url = queue.shift()!
      const normalized = normalizeUrl(url, startUrl)
      if (!normalized || visited.has(normalized)) continue
      visited.add(normalized)

      const page = await context.newPage()
      const evidence: RouteEvidence = {
        url: normalized,
        consoleErrors: [],
        failedRequests: [],
        httpErrors: [],
      }

      page.on('console', (msg) => {
        if (msg.type() === 'error') evidence.consoleErrors.push(msg.text())
      })
      page.on('requestfailed', (req) => {
        evidence.failedRequests.push({ url: req.url(), method: req.method() })
      })
      page.on('response', (res) => {
        if (res.status() >= 400) {
          evidence.httpErrors.push({ url: res.url(), status: res.status() })
        }
      })

      try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 20000 })
        await page.waitForTimeout(1000)

        // Capture screenshot
        evidence.screenshotUrl = await saveScreenshot(page, explorationId, normalized.replace(/\//g, '_'))

        // Collect links for crawl
        const hrefs = await page.$$eval('a[href]', (els) => els.map((el) => (el as HTMLAnchorElement).href))
        for (const href of hrefs) {
          const n = normalizeUrl(href, startUrl)
          if (n && !visited.has(n) && !queue.includes(n)) queue.push(n)
        }

        // Try interacting with visible forms/buttons (non-navigation)
        try {
          const buttons = await page.$$('button:not([type="submit"]):not(nav button):not(header button)')
          for (const btn of buttons.slice(0, 3)) {
            const visible = await btn.isVisible()
            if (visible) {
              await btn.click({ timeout: 3000 }).catch(() => {})
              await page.waitForTimeout(500)
            }
          }
        } catch {}
      } catch (err: any) {
        evidence.consoleErrors.push(`Navigation error: ${err.message}`)
      }

      results.push(evidence)
      await page.close()
    }
  } finally {
    await browser.close()
  }

  // Ask Claude to analyze findings
  const analysisPrompt = `You are a senior QA engineer. Analyze these crawl results from ${startUrl} and identify bugs, warnings, and informational notes.

${routeContext ? `Route context:\n${routeContext}\n` : ''}

Crawl results (${results.length} routes visited):
${JSON.stringify(results.map(r => ({
  url: r.url,
  consoleErrors: r.consoleErrors,
  failedRequests: r.failedRequests,
  httpErrors: r.httpErrors,
})), null, 2)}

Return ONLY a JSON object:
{
  "summary": "2-4 sentence overall assessment of the site's health",
  "findings": [
    {
      "type": "BUG|WARNING|INFO",
      "route": "/the-path",
      "title": "short title under 60 chars",
      "description": "detailed description with user impact",
      "evidence": "relevant raw data as a string"
    }
  ]
}

Prioritize: JS errors breaking functionality (BUG), failed API calls (BUG), 4xx/5xx responses (BUG), missing error handling (WARNING), slow loads (WARNING), navigation structure (INFO).
Only include genuine issues — don't flag irrelevant 3rd party resources.`

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    messages: [{ role: 'user', content: analysisPrompt }],
  })

  const text = response.content[0].type === 'text' ? response.content[0].text : '{}'
  const jsonMatch = text.match(/\{[\s\S]*\}/)
  const analysis = jsonMatch ? JSON.parse(jsonMatch[0]) : { summary: 'Analysis failed.', findings: [] }

  // Save findings with screenshots mapped to routes
  const screenshotMap = Object.fromEntries(results.map((r) => [r.url, r.screenshotUrl]))

  for (const finding of analysis.findings || []) {
    const routeUrl = new URL(finding.route, startUrl).toString()
    await prisma.finding.create({
      data: {
        explorationId,
        type: finding.type,
        route: finding.route,
        title: finding.title,
        description: finding.description,
        evidence: finding.evidence || null,
        screenshotUrl: screenshotMap[routeUrl] || screenshotMap[finding.route] || null,
      },
    })
  }

  await prisma.exploration.update({
    where: { id: explorationId },
    data: { status: 'COMPLETED', completedAt: new Date(), summary: analysis.summary },
  })
}

const worker = new Worker<ExploreJobData>(
  'qa-explorations',
  async (job: Job<ExploreJobData>) => {
    const { explorationId, url, routeContext } = job.data
    try {
      await exploreSite(explorationId, url, routeContext)
    } catch (err: any) {
      await prisma.exploration.update({
        where: { id: explorationId },
        data: { status: 'FAILED', completedAt: new Date(), summary: `Exploration failed: ${err.message}` },
      })
      throw err
    }
  },
  { connection, concurrency: 1 }
)

worker.on('completed', (job) => console.log(`[explorer] Exploration ${job.data.explorationId} completed`))
worker.on('failed', (job, err) => console.error(`[explorer] Exploration ${job?.data?.explorationId} failed:`, err.message))

console.log('[opg-qa explorer] Listening on queue: qa-explorations')

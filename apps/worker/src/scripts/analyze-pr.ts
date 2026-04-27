/**
 * Throwaway validation script: PR diff → targeted workflow steps
 *
 * Usage:
 *   npx ts-node src/scripts/analyze-pr.ts <PR_URL> <BASE_URL>
 *
 * Example:
 *   npx ts-node src/scripts/analyze-pr.ts https://github.com/owner/repo/pull/42 https://staging.myapp.com
 *
 * Purpose: Validate that Claude can generate useful, targeted test steps
 * from a real PR diff BEFORE we build any UI or API around this.
 *
 * Set GITHUB_TOKEN and ANTHROPIC_API_KEY in apps/worker/.env
 */

import Anthropic from '@anthropic-ai/sdk'
import * as fs from 'fs'
import * as path from 'path'

// Load .env manually (no dotenv package in worker deps)
function loadEnv() {
  const envPath = path.join(__dirname, '../../.env')
  try {
    const lines = fs.readFileSync(envPath, 'utf-8').split('\n')
    for (const line of lines) {
      const match = line.match(/^([^#=]+)=(.*)$/)
      if (match) {
        const key = match[1].trim()
        const val = match[2].trim().replace(/^["']|["']$/g, '')
        if (!process.env[key]) process.env[key] = val
      }
    }
  } catch {
    // .env not found — rely on shell environment
  }
}

loadEnv()

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

function makeHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github.v3+json' }
  if (process.env.GITHUB_TOKEN) headers['Authorization'] = `token ${process.env.GITHUB_TOKEN}`
  return headers
}

function scoreFile(filePath: string): number {
  if (filePath.match(/app\/.+\/page\.tsx?$/)) return 10
  if (filePath.match(/pages\/.+\.tsx?$/)) return 9
  if (filePath.match(/components\/.+\.tsx?$/)) return 8
  if (filePath.match(/app\/api\/.+\/route\.ts$/)) return 7
  if (filePath.match(/prisma\/schema\.prisma$/)) return 6
  if (filePath.match(/schema\.(ts|zod\.ts)$/)) return 5
  return 0
}

interface DiffFile {
  filename: string
  status: string
  patch?: string
  additions: number
  deletions: number
}

async function fetchPRDiff(owner: string, repo: string, prNumber: string): Promise<DiffFile[]> {
  const url = `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/files`
  console.log(`\nFetching PR diff: ${url}`)

  const res = await fetch(url, { headers: makeHeaders() })
  if (!res.ok) {
    if (res.status === 401) throw new Error('GitHub auth failed — set GITHUB_TOKEN in apps/worker/.env')
    if (res.status === 404) throw new Error(`PR not found: ${owner}/${repo}#${prNumber}`)
    throw new Error(`GitHub API error: ${res.status} ${res.statusText}`)
  }

  const files: DiffFile[] = await res.json()
  console.log(`Found ${files.length} changed files`)
  return files
}

function parsePRUrl(prUrl: string): { owner: string; repo: string; prNumber: string } {
  const match = prUrl.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/)
  if (!match) throw new Error(`Invalid PR URL. Expected: https://github.com/owner/repo/pull/123\nGot: ${prUrl}`)
  return { owner: match[1], repo: match[2], prNumber: match[3] }
}

function summarizeDiff(files: DiffFile[]): string {
  const uiFiles = files
    .map(f => ({ ...f, score: scoreFile(f.filename) }))
    .filter(f => f.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)

  if (uiFiles.length === 0) {
    // Fallback: take first 8 files even if low score
    return files.slice(0, 8).map(f =>
      `FILE: ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})\n${(f.patch || '').slice(0, 800)}`
    ).join('\n\n---\n\n')
  }

  return uiFiles.map(f =>
    `FILE: ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})\n${(f.patch || '').slice(0, 800)}`
  ).join('\n\n---\n\n')
}

async function generateWorkflow(prUrl: string, baseUrl: string) {
  const { owner, repo, prNumber } = parsePRUrl(prUrl)
  const files = await fetchPRDiff(owner, repo, prNumber)

  const uiFiles = files.filter(f => scoreFile(f.filename) > 0)
  const allChangedRoutes = files
    .map(f => f.filename)
    .filter(f => f.match(/\/(page|route)\.(tsx?|ts)$/))
    .map(f => {
      // Extract route from file path: app/dashboard/settings/page.tsx → /dashboard/settings
      const m = f.match(/app\/(.+)\/(?:page|route)\.(tsx?|ts)$/)
      return m ? '/' + m[1].replace(/\[.*?\]/g, ':param') : null
    })
    .filter(Boolean)

  console.log(`\nUI-relevant files changed: ${uiFiles.length}`)
  console.log(`Routes affected: ${allChangedRoutes.length > 0 ? allChangedRoutes.join(', ') : 'none detected'}`)

  const diffSummary = summarizeDiff(files)

  console.log(`\nSending ${diffSummary.length} chars to Claude Haiku...`)

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: `You are a QA automation expert. A developer just opened a pull request that changed the following files. Generate a focused Playwright test workflow that verifies the specific changes made in this PR.

Repository: ${owner}/${repo}
PR #${prNumber}
Base URL to test against: ${baseUrl}
Routes likely affected: ${allChangedRoutes.join(', ') || 'unknown — infer from file paths'}

RULES:
- Only test what actually changed in this PR, not the whole app
- Generate 6-10 focused steps
- Use exact button/link text from the diff patches for selectors
- If a form was changed, test filling and submitting it
- If a route was added, navigate to it and verify key elements are visible
- If an API route changed, test the UI flow that calls it
- Pages that load async data need a wait step (waitMs: 3000) after navigate before any assert
- Routes that require prior navigation state must include all prerequisite navigate/click steps first

ASSERTION FORMAT RULES (critical — wrong format causes test failure):
- To check an element exists: assertion must be "visible=SELECTOR" (e.g. "visible=.package-card", "visible=button[type='submit']")
- To check text on page: assertion must be "text=EXACT TEXT"
- To check URL changed: assertion must be "url contains /some-path"
- NEVER put a human-readable sentence in the assertion field

Return ONLY valid JSON (no markdown, no explanation):
{
  "name": "PR #${prNumber}: brief description of what changed",
  "description": "what this PR does and why these tests cover it",
  "route": "primary route being tested",
  "affectedRoutes": ["list of routes touched by this PR"],
  "steps": [
    {
      "type": "navigate|click|fill|assert|screenshot|wait|select",
      "label": "human readable step description",
      "selector": "CSS or text selector (click/fill/select only)",
      "value": "value if applicable",
      "url": "/path (for navigate only)",
      "assertion": "visible=SELECTOR | text=TEXT | url contains PATH (assert only)",
      "waitMs": 3000
    }
  ]
}

Changed files diff:
${diffSummary}`,
      },
    ],
  })

  const text = response.content[0].type === 'text' ? response.content[0].text : ''

  if (response.stop_reason === 'max_tokens') {
    console.error('\nWARNING: Claude hit max_tokens — response truncated')
  }

  const jsonMatch = text.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    console.error('\nClaude returned non-JSON response:')
    console.error(text)
    process.exit(1)
  }

  let workflow: any
  try {
    workflow = JSON.parse(jsonMatch[0])
  } catch (e: any) {
    console.error('\nJSON parse failed:', e.message)
    console.error('Raw response:', text.slice(0, 500))
    process.exit(1)
  }

  return workflow
}

async function main() {
  const [, , prUrl, baseUrl] = process.argv

  if (!prUrl || !baseUrl) {
    console.error('Usage: npx ts-node src/scripts/analyze-pr.ts <PR_URL> <BASE_URL>')
    console.error('Example: npx ts-node src/scripts/analyze-pr.ts https://github.com/owner/repo/pull/42 https://staging.myapp.com')
    process.exit(1)
  }

  if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY === 'sk-ant-...') {
    console.error('ANTHROPIC_API_KEY not set in apps/worker/.env')
    process.exit(1)
  }

  try {
    const workflow = await generateWorkflow(prUrl, baseUrl)

    console.log('\n' + '='.repeat(60))
    console.log('GENERATED WORKFLOW')
    console.log('='.repeat(60))
    console.log(JSON.stringify(workflow, null, 2))
    console.log('='.repeat(60))
    console.log(`\nSteps generated: ${workflow.steps?.length ?? 0}`)
    console.log('Routes covered:', workflow.affectedRoutes?.join(', ') || workflow.route)
    console.log('\nEyeball check:')
    console.log('  - Are these tests you would actually run?')
    console.log('  - Do the selectors match real UI elements?')
    console.log('  - Is the scope right (not too broad, not too narrow)?')
  } catch (err: any) {
    console.error('\nError:', err.message)
    process.exit(1)
  }
}

main()

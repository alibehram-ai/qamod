import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

function makeHeaders(token?: string): Record<string, string> {
  const resolved = token || process.env.GITHUB_TOKEN
  const headers: Record<string, string> = { Accept: 'application/vnd.github.v3+json' }
  if (resolved) headers['Authorization'] = `token ${resolved}`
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

function parsePRUrl(prUrl: string) {
  const match = prUrl.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/)
  if (!match) throw new Error('Invalid PR URL. Expected: https://github.com/owner/repo/pull/123')
  return { owner: match[1], repo: match[2], prNumber: match[3] }
}

function buildDiffSummary(files: DiffFile[]): string {
  const scored = files
    .map(f => ({ ...f, score: scoreFile(f.filename) }))
    .sort((a, b) => b.score - a.score)

  const uiFiles = scored.filter(f => f.score > 0).slice(0, 8)
  const toSummarise = uiFiles.length > 0 ? uiFiles : scored.slice(0, 8)

  return toSummarise
    .map(f => `FILE: ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})\n${(f.patch || '').slice(0, 800)}`)
    .join('\n\n---\n\n')
}

function extractAffectedRoutes(files: DiffFile[]): string[] {
  return files
    .map(f => {
      const m = f.filename.match(/app\/(.+)\/(?:page|route)\.(tsx?|ts)$/)
      return m ? '/' + m[1].replace(/\[.*?\]/g, ':param') : null
    })
    .filter((r): r is string => r !== null)
}

export async function POST(req: NextRequest) {
  try {
    const { prUrl, baseUrl, token } = await req.json()

    if (!prUrl) return NextResponse.json({ error: 'prUrl is required' }, { status: 400 })
    if (!baseUrl) return NextResponse.json({ error: 'baseUrl is required' }, { status: 400 })

    const { owner, repo, prNumber } = parsePRUrl(prUrl)

    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/files`,
      { headers: makeHeaders(token) }
    )

    if (!res.ok) {
      if (res.status === 401) return NextResponse.json({ error: 'GitHub auth failed — provide a token for private repos' }, { status: 401 })
      if (res.status === 404) return NextResponse.json({ error: `PR not found: ${owner}/${repo}#${prNumber}` }, { status: 404 })
      return NextResponse.json({ error: `GitHub API error: ${res.status}` }, { status: 500 })
    }

    const files: DiffFile[] = await res.json()
    const affectedRoutes = extractAffectedRoutes(files)
    const diffSummary = buildDiffSummary(files)

    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      messages: [
        {
          role: 'user',
          content: `You are a QA automation expert. A developer opened a pull request that changed the following files. Generate a focused Playwright test workflow that verifies only the specific changes in this PR.

Repository: ${owner}/${repo}
PR #${prNumber}
Base URL: ${baseUrl}
Routes likely affected: ${affectedRoutes.join(', ') || 'infer from file paths'}

RULES:
- Test only what changed in this PR, not the whole app
- Generate 6-10 focused steps
- Use exact button/link text from the diff for selectors where visible
- If a component was added/changed, verify it renders and its interactions work
- If a route was added, navigate to it and assert key elements exist
- Pages that load data from an API need a wait step (waitMs: 3000) after navigate before any assert
- Routes that require prior navigation state (e.g. a multi-step flow) must include all prerequisite navigate/click steps first

ASSERTION FORMAT RULES (critical — wrong format causes test failure):
- To check an element exists: use type "assert" with assertion "visible=SELECTOR" (e.g. "visible=[data-testid='card']", "visible=.package-card", "visible=button")
- To check text on page: use assertion "text=EXACT TEXT" (e.g. "text=Package Selected")
- To check URL: use assertion "url contains /some-path"
- NEVER put a human-readable sentence in the assertion field — it must be one of the three formats above

Return ONLY valid JSON (no markdown):
{
  "name": "PR #${prNumber}: brief description",
  "description": "what this PR does and why these tests cover it",
  "route": "primary route being tested",
  "affectedRoutes": ["routes touched by this PR"],
  "steps": [
    {
      "type": "navigate|click|fill|assert|screenshot|wait|select",
      "label": "human readable description",
      "selector": "CSS or text selector (for click/fill/select steps)",
      "value": "value if applicable",
      "url": "/path (navigate only)",
      "assertion": "visible=SELECTOR | text=TEXT | url contains PATH (assert only)",
      "waitMs": 3000
    }
  ]
}

Changed files:
${diffSummary}`,
        },
      ],
    })

    if (response.stop_reason === 'max_tokens') {
      return NextResponse.json({ error: 'AI response truncated — try a smaller PR' }, { status: 500 })
    }

    const text = response.content[0].type === 'text' ? response.content[0].text : ''
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return NextResponse.json({ error: 'Could not parse workflow from AI response' }, { status: 500 })

    let workflow: any
    try {
      workflow = JSON.parse(jsonMatch[0])
    } catch {
      return NextResponse.json({ error: 'AI returned malformed JSON' }, { status: 500 })
    }

    return NextResponse.json({
      ...workflow,
      prUrl,
      prNumber,
      repo: `${owner}/${repo}`,
      filesChanged: files.length,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Unexpected error' }, { status: 500 })
  }
}

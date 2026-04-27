import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

function scoreFile(filePath: string): number {
  if (filePath.match(/app\/.+\/page\.tsx?$/)) return 10
  if (filePath.match(/pages\/.+\.tsx?$/)) return 9
  if (filePath.match(/app\/api\/.+\/route\.ts$/)) return 8
  if (filePath.match(/prisma\/schema\.prisma$/)) return 7
  if (filePath.match(/schema\.(ts|zod\.ts)$/)) return 6
  if (filePath.match(/lib\/apis\/.+\.ts$/)) return 5
  if (filePath.match(/components\/.+\.tsx?$/)) return 4
  if (filePath.match(/interfaces\/.+\.ts$/)) return 3
  return 0
}

function makeHeaders(token?: string): Record<string, string> {
  // UI-supplied token takes priority, then fall back to env var
  const resolved = token || process.env.GITHUB_TOKEN
  const headers: Record<string, string> = { Accept: 'application/vnd.github.v3+json' }
  if (resolved) headers['Authorization'] = `token ${resolved}`
  return headers
}

async function fetchRepoTree(owner: string, repo: string, branch: string, token?: string) {
  const headers = makeHeaders(token)
  const branchesToTry = [branch, ...(branch === 'main' ? ['master', 'develop'] : ['main', 'master'])]

  console.log(`[github-analyze] Fetching tree for ${owner}/${repo}, branches to try: ${branchesToTry.join(', ')}`)
  console.log(`[github-analyze] Auth: ${headers['Authorization'] ? 'token present' : 'NO TOKEN — will fail for private repos'}`)

  for (const b of branchesToTry) {
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${b}?recursive=1`,
      { headers }
    )
    console.log(`[github-analyze] Branch "${b}" → ${res.status} ${res.statusText}`)
    if (res.ok) {
      const data = await res.json()
      const files = (data.tree as Array<{ path: string; type: string }>).filter((f) => f.type === 'blob')
      console.log(`[github-analyze] Found ${files.length} files on branch "${b}"`)
      return files
    }
    if (res.status === 404) continue
    throw new Error(`GitHub API error: ${res.status} ${res.statusText}`)
  }

  throw new Error(
    `Repository "${owner}/${repo}" not found or is private. Add GITHUB_TOKEN to your .env or paste a token in the GitHub Token field.`
  )
}

async function fetchFileContent(owner: string, repo: string, filePath: string, token?: string): Promise<string | null> {
  const headers = { ...makeHeaders(token), Accept: 'application/vnd.github.v3.raw' }
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`, { headers })
  if (!res.ok) {
    console.warn(`[github-analyze] Failed to fetch ${filePath}: ${res.status}`)
    return null
  }
  return res.text()
}

export async function POST(req: NextRequest) {
  try {
    const { repoUrl, token, targetUrl, branch = 'main' } = await req.json()

    if (!repoUrl) return NextResponse.json({ error: 'repoUrl is required' }, { status: 400 })
    if (!targetUrl) return NextResponse.json({ error: 'targetUrl is required' }, { status: 400 })

    const match = repoUrl.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/)
    if (!match) return NextResponse.json({ error: 'Invalid GitHub URL' }, { status: 400 })
    const [, owner, repo] = match

    console.log(`[github-analyze] Starting analysis: ${owner}/${repo} → ${targetUrl}`)

    const tree = await fetchRepoTree(owner, repo, branch, token)
    const ranked = tree
      .map((f) => ({ ...f, score: scoreFile(f.path) }))
      .filter((f) => f.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)

    console.log(`[github-analyze] Top ${ranked.length} files selected:`, ranked.map((f) => `${f.path} (score:${f.score})`))

    const contents = await Promise.all(
      ranked.map(async (f) => {
        const content = await fetchFileContent(owner, repo, f.path, token)
        return content ? `\n\n// FILE: ${f.path}\n${content.slice(0, 1500)}` : null
      })
    )
    const sourceCode = contents.filter(Boolean).join('')

    if (!sourceCode) {
      console.error('[github-analyze] No source code could be read from repo')
      return NextResponse.json({ error: 'No relevant source files found in this repository.' }, { status: 500 })
    }

    console.log(`[github-analyze] Sending ${sourceCode.length} chars of source to Claude`)
    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      messages: [
        {
          role: 'user',
          content: `You are a QA automation expert. Analyze this repository's source code and generate a comprehensive Playwright test workflow.

Repository: ${owner}/${repo}
Target URL: ${targetUrl}

Generate a focused workflow of 8-12 steps covering the core user journey for the target URL only (not the entire app).

IMPORTANT: Use the exact button/link text as it appears in the source code for selectors (e.g. button:has-text('Log In') not button:has-text('Login')).

Return ONLY valid JSON:
{
  "name": "string",
  "description": "string",
  "route": "the primary route being tested",
  "steps": [
    {
      "type": "navigate|click|fill|assert|screenshot|wait|select",
      "label": "human readable step description",
      "selector": "CSS or text selector using exact text from source",
      "value": "value if applicable",
      "url": "/path (for navigate only)",
      "assertion": "what to verify (for assert only)",
      "waitMs": 1000
    }
  ]
}

Source code:
${sourceCode}`,
        },
      ],
    })

    const text = response.content[0].type === 'text' ? response.content[0].text : ''
    const stopReason = response.stop_reason
    console.log(`[github-analyze] Claude stop_reason: ${stopReason}, response length: ${text.length} chars`)

    if (stopReason === 'max_tokens') {
      console.error('[github-analyze] Claude hit max_tokens — response was truncated')
      return NextResponse.json({ error: 'AI response was too long and got cut off. Try a more specific targetUrl to reduce scope.' }, { status: 500 })
    }

    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      console.error('[github-analyze] Claude response could not be parsed as JSON:', text.slice(0, 300))
      return NextResponse.json({ error: 'Could not parse workflow from AI response' }, { status: 500 })
    }

    let workflow: any
    try {
      workflow = JSON.parse(jsonMatch[0])
    } catch (parseErr: any) {
      console.error('[github-analyze] JSON.parse failed:', parseErr.message)
      console.error('[github-analyze] Raw JSON snippet around error:', jsonMatch[0].slice(Math.max(0, parseInt(parseErr.message.match(/\d+/)?.[0] ?? '0') - 100), parseInt(parseErr.message.match(/\d+/)?.[0] ?? '0') + 100))
      return NextResponse.json({ error: `AI returned malformed JSON: ${parseErr.message}` }, { status: 500 })
    }

    console.log(`[github-analyze] Done — generated workflow "${workflow.name}" with ${workflow.steps?.length ?? 0} steps`)
    return NextResponse.json(workflow)
  } catch (err: any) {
    console.error('[github-analyze] Error:', err.message)
    return NextResponse.json({ error: err.message || 'Unexpected error' }, { status: 500 })
  }
}

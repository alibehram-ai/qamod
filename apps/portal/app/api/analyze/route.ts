import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(req: NextRequest) {
  const { project, route } = await req.json()

  // Resolve path to the project on disk
  const projectPaths: Record<string, string> = {
    'client-portal': process.env.CLIENT_PORTAL_PATH || '',
    'kkls-fe': process.env.FE_PATH || '',
    'lsld-next': process.env.NEXT_PATH || '',
  }

  const projectRoot = projectPaths[project]
  if (!projectRoot) {
    return NextResponse.json({ error: 'Unknown project' }, { status: 400 })
  }

  // Read relevant source files for the route
  const routeDir = join(projectRoot, 'app', route)
  const filesToRead = [
    join(routeDir, 'page.tsx'),
    join(routeDir, 'page.ts'),
    join(projectRoot, 'app', route + '.tsx'),
  ]

  let sourceCode = ''
  for (const filePath of filesToRead) {
    if (existsSync(filePath)) {
      sourceCode += `\n\n// FILE: ${filePath}\n` + readFileSync(filePath, 'utf-8')
    }
  }

  if (!sourceCode) {
    return NextResponse.json({ error: 'Could not find source files for route' }, { status: 404 })
  }

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: `You are a QA automation expert. Analyze the following Next.js page source code and generate a structured test workflow as JSON.

The workflow should include steps that a manual QA engineer would perform, covering:
1. Happy path (main success scenario)
2. Key edge cases (empty fields, invalid input)
3. Assertions (what should be visible/true after each key action)

Return ONLY a valid JSON object with this shape:
{
  "name": "string - descriptive workflow name",
  "description": "string - what this workflow tests",
  "steps": [
    {
      "type": "navigate|click|fill|assert|screenshot|wait|select",
      "label": "Human readable description of this step",
      "selector": "CSS selector or text content for the element",
      "value": "Value to fill/select (if applicable)",
      "url": "URL to navigate to (if navigate type)",
      "assertion": "What to assert (if assert type)",
      "waitMs": 1000
    }
  ]
}

Source code for route "${route}" in project "${project}":
${sourceCode}`,
      },
    ],
  })

  const content = response.content[0]
  if (content.type !== 'text') {
    return NextResponse.json({ error: 'Unexpected AI response' }, { status: 500 })
  }

  // Extract JSON from the response
  const jsonMatch = content.text.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    return NextResponse.json({ error: 'Could not parse workflow from AI response' }, { status: 500 })
  }

  const workflow = JSON.parse(jsonMatch[0])
  return NextResponse.json(workflow)
}

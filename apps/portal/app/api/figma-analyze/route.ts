import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(req: NextRequest) {
  try {
  const formData = await req.formData()
  const image = formData.get('image') as File | null
  const route = (formData.get('route') as string) || '/'
  const projectName = (formData.get('projectName') as string) || ''

  if (!image) return NextResponse.json({ error: 'image is required' }, { status: 400 })

  const buffer = await image.arrayBuffer()
  const base64 = Buffer.from(buffer).toString('base64')
  const mediaType = (image.type || 'image/png') as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: mediaType, data: base64 },
          },
          {
            type: 'text',
            text: `You are a QA automation expert performing Test-Driven Development (TDD) from a Figma design.

Project: ${projectName || 'unknown'}
Route: ${route}

Analyze this UI design screenshot and generate a Playwright test workflow that:
1. Maps every visible interactive element to a test step (buttons, inputs, dropdowns, links, checkboxes, tabs)
2. Tests the expected happy path through the interface
3. Asserts that key UI elements are visible (even if not yet implemented — these tests will fail red until built, then pass green)
4. Includes screenshot steps at key points

This workflow is the TDD spec — developers will implement the UI until all steps pass.

Return ONLY valid JSON:
{
  "name": "string — name derived from what the design shows",
  "description": "string — what feature this design represents",
  "route": "${route}",
  "steps": [
    {
      "type": "navigate|click|fill|assert|screenshot|wait|select",
      "label": "human readable step description",
      "selector": "CSS or text selector based on visible labels/text in the design",
      "value": "value if applicable",
      "url": "/path (for navigate only)",
      "assertion": "what to verify (for assert only)",
      "waitMs": 1000
    }
  ]
}`,
          },
        ],
      },
    ],
  })

  const text = response.content[0].type === 'text' ? response.content[0].text : ''
  const jsonMatch = text.match(/\{[\s\S]*\}/)
  if (!jsonMatch) return NextResponse.json({ error: 'Could not parse workflow from AI response' }, { status: 500 })

  return NextResponse.json(JSON.parse(jsonMatch[0]))
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Unexpected error' }, { status: 500 })
  }
}

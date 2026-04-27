import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(req: NextRequest) {
  try {
  const { description, project, baseUrl, authEmail, authPassword } = await req.json()

  if (!description) {
    return NextResponse.json({ error: 'Description is required' }, { status: 400 })
  }

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: `You are a QA automation expert converting plain English test descriptions into structured Playwright test workflows.

Context:
- Project: ${project}
- Base URL: ${baseUrl || 'provided at runtime'}${authEmail && authPassword ? `\n- UAT credentials: email="${authEmail}", password="${authPassword}" — include a login flow at the start if the route requires authentication` : ''}
- Available step types and when to use them:
  - "navigate": go to a URL path (use url field like "/login" or "/photo-sessions")
  - "fill": type into an input (use selector + value)
  - "click": click a button/link (use selector)
  - "select": choose a dropdown option (use selector + value)
  - "assert": verify something is visible or URL changed (use assertion field: "text=Success", "url contains /dashboard", "visible=.success-banner")
  - "screenshot": capture the current state (no extra fields needed)
  - "wait": pause for a moment (use waitMs field, default 1000)

Selector tips:
- Prefer text-based: "text=Submit", "text=Login"
- Use role-based: "button:has-text('Save')", "input[placeholder='Email']"
- Use data attributes if obvious: "[data-testid='submit-btn']"
- For form fields use label text: "input[name='email']", "#password"

Return ONLY a valid JSON object, no explanation:
{
  "name": "short descriptive name",
  "description": "one sentence describing what this tests",
  "route": "the main route being tested e.g. /photo-sessions",
  "steps": [
    {
      "type": "navigate|fill|click|select|assert|screenshot|wait",
      "label": "human readable description",
      "selector": "CSS selector or text selector (omit if not needed)",
      "value": "value to type or select (omit if not needed)",
      "url": "path like /login (only for navigate type)",
      "assertion": "what to check (only for assert type)",
      "waitMs": 1000
    }
  ]
}

Always include a screenshot step after key actions (form submission, page navigation, important state changes).
Always include assert steps to verify the expected outcome.
If login is mentioned, always start with navigate to /login, fill email + password, click login button, assert logged in.

User's description:
"${description}"`,
      },
    ],
  })

  const content = response.content[0]
  if (content.type !== 'text') {
    return NextResponse.json({ error: 'Unexpected AI response' }, { status: 500 })
  }

  const jsonMatch = content.text.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    return NextResponse.json({ error: 'Could not parse workflow from AI response' }, { status: 500 })
  }

  const workflow = JSON.parse(jsonMatch[0])
  return NextResponse.json(workflow)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Unexpected error' }, { status: 500 })
  }
}

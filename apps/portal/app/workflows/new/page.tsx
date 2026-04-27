'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'

const PROJECTS = ['client-portal', 'kkls-fe', 'lsld-next']
const STEP_TYPES = ['navigate', 'click', 'fill', 'assert', 'screenshot', 'wait', 'select']
type Tab = 'plain' | 'github' | 'figma' | 'analyze' | 'manual'

interface Step {
  type: string
  label: string
  selector?: string
  value?: string
  url?: string
  assertion?: string
  waitMs?: number
}

export default function NewWorkflowPage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [tab, setTab] = useState<Tab>('plain')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [project, setProject] = useState(PROJECTS[0])
  const [route, setRoute] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [steps, setSteps] = useState<Step[]>([])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // UAT credentials — used for AI generation context only, never saved to DB
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')

  // Plain English
  const [plainText, setPlainText] = useState('')

  // GitHub
  const [repoUrl, setRepoUrl] = useState('')
  const [ghToken, setGhToken] = useState('')
  const [ghBranch, setGhBranch] = useState('main')
  const [targetUrl, setTargetUrl] = useState('')

  // Figma
  const [figmaFile, setFigmaFile] = useState<File | null>(null)
  const [figmaPreview, setFigmaPreview] = useState<string>('')
  const [figmaRoute, setFigmaRoute] = useState('/')

  function applyResult(data: any) {
    if (data.name) setName(data.name)
    if (data.description) setDescription(data.description)
    if (data.route) setRoute(data.route)
    if (data.steps?.length) setSteps(data.steps)
    setError('')
  }

  async function generate(endpoint: string, body: any) {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Generation failed'); return }
      applyResult(data)
    } catch {
      setError('Connection failed')
    } finally {
      setLoading(false)
    }
  }

  async function generateFigma() {
    if (!figmaFile) return
    setLoading(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('image', figmaFile)
      fd.append('route', figmaRoute)
      fd.append('projectName', project)
      const res = await fetch('/api/figma-analyze', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Analysis failed'); return }
      applyResult(data)
    } catch {
      setError('Connection failed')
    } finally {
      setLoading(false)
    }
  }

  function handleFigmaFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setFigmaFile(file)
    setFigmaPreview(URL.createObjectURL(file))
  }

  function addStep() { setSteps([...steps, { type: 'click', label: '' }]) }
  function removeStep(i: number) { setSteps(steps.filter((_, idx) => idx !== i)) }
  function moveStep(i: number, dir: -1 | 1) {
    const u = [...steps]; const t = i + dir
    if (t < 0 || t >= u.length) return
    ;[u[i], u[t]] = [u[t], u[i]]; setSteps(u)
  }
  function updateStep(i: number, field: string, value: string | number) {
    const u = [...steps]; u[i] = { ...u[i], [field]: value }; setSteps(u)
  }

  async function save() {
    if (!name || !route || !baseUrl || steps.length === 0) return
    setSaving(true)
    try {
      await fetch('/api/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, project, route, baseUrl, steps, authEmail: authEmail || undefined, authPassword: authPassword || undefined }),
      })
      router.push('/workflows')
    } finally { setSaving(false) }
  }

  const canSave = name && route && baseUrl && steps.length > 0

  const tabs: [Tab, string][] = [
    ['plain', 'Plain English'],
    ['github', 'GitHub Repo'],
    ['figma', 'Figma TDD'],
    ['analyze', 'Scan Code'],
    ['manual', 'Manual'],
  ]

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold text-white mb-1">New Workflow</h1>
      <p className="text-gray-400 text-sm mb-6">
        Choose how to create your test workflow.
      </p>

      {/* Project + Base URL */}
      <section className="grid grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-xs text-gray-400 mb-1">Project</label>
          <select value={project} onChange={(e) => setProject(e.target.value)}
            className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm">
            {PROJECTS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Base URL (run target)</label>
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://staging.com.au"
            className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
        </div>
      </section>

      {/* UAT Credentials */}
      <section className="grid grid-cols-2 gap-4 mb-6 p-4 rounded-lg border border-gray-800 bg-gray-900/40">
        <div className="col-span-2">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
            UAT Credentials <span className="normal-case font-normal text-gray-600">— saved with workflow, used for login during runs</span>
          </p>
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Email</label>
          <input
            type="email"
            value={authEmail}
            onChange={e => setAuthEmail(e.target.value)}
            placeholder="test@example.com"
            className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Password</label>
          <input
            type="password"
            value={authPassword}
            onChange={e => setAuthPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600"
          />
        </div>
      </section>

      {/* Tabs */}
      <div className="flex border-b border-gray-800 mb-6 overflow-x-auto">
        {tabs.map(([id, label]) => (
          <button key={id} onClick={() => { setTab(id); setError('') }}
            className={cn('px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap',
              tab === id ? 'border-violet-500 text-violet-400' : 'border-transparent text-gray-500 hover:text-gray-300')}>
            {label}
          </button>
        ))}
      </div>

      {/* ── Plain English ── */}
      {tab === 'plain' && (
        <section className="mb-6 space-y-3">
          <textarea value={plainText} onChange={(e) => setPlainText(e.target.value)} rows={5}
            placeholder={`Describe the test in plain English, e.g:\n"Log into orion-client-portal as a  client with test.com / pass123, go to /sessions, open the albums form, select the first album, submit, and verify a success message appears"`}
            className="w-full bg-gray-900 border border-gray-700 focus:border-violet-600 text-gray-100 rounded-md px-3 py-3 text-sm placeholder-gray-600 resize-none outline-none" />
          <div className="flex items-center justify-between">
            <p className="text-xs text-gray-600">Claude converts your description into Playwright steps.</p>
            <button onClick={() => generate('/api/generate', { description: plainText, project, baseUrl, authEmail: authEmail || undefined, authPassword: authPassword || undefined })}
              disabled={!plainText.trim() || loading}
              className="text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white px-5 py-2 rounded-md transition-colors ml-4">
              {loading ? 'Generating...' : 'Generate Steps'}
            </button>
          </div>
        </section>
      )}

      {/* ── GitHub Repo ── */}
      {tab === 'github' && (
        <section className="mb-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs text-gray-400 mb-1">GitHub Repo URL</label>
              <input value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/your-org/orion-client-portal"
                className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Branch</label>
              <input value={ghBranch} onChange={(e) => setGhBranch(e.target.value)}
                placeholder="main"
                className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">
                GitHub Token <span className="text-gray-600">(for private repos)</span>
              </label>
              <input type="password" value={ghToken} onChange={(e) => setGhToken(e.target.value)}
                placeholder="ghp_..."
                className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs text-gray-400 mb-1">Target test URL</label>
              <input value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://staging.com.au"
                className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
            </div>
          </div>
          <div className="flex items-center justify-between p-4 rounded-lg border border-violet-800 bg-violet-950/30">
            <div>
              <p className="text-sm font-medium text-violet-300">AI reads your repo</p>
              <p className="text-xs text-violet-400 mt-0.5">
                Claude fetches pages, components, API routes and schemas from GitHub and generates a comprehensive workflow.
              </p>
            </div>
            <button onClick={() => generate('/api/github-analyze', { repoUrl, token: ghToken || undefined, targetUrl, branch: ghBranch, authEmail: authEmail || undefined, authPassword: authPassword || undefined })}
              disabled={!repoUrl || !targetUrl || loading}
              className="text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white px-4 py-2 rounded-md transition-colors shrink-0 ml-4">
              {loading ? 'Analyzing...' : 'Analyze Repo'}
            </button>
          </div>
        </section>
      )}

      {/* ── Figma TDD ── */}
      {tab === 'figma' && (
        <section className="mb-6 space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Route this design represents</label>
            <input value={figmaRoute} onChange={(e) => setFigmaRoute(e.target.value)}
              placeholder="/photo-sessions"
              className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-2">Upload Figma design screenshot or export</label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                'border-2 border-dashed rounded-lg cursor-pointer transition-colors',
                figmaPreview ? 'border-gray-700' : 'border-gray-700 hover:border-violet-600 py-10 text-center'
              )}
            >
              {figmaPreview ? (
                <img src={figmaPreview} alt="Figma design" className="w-full rounded-lg" />
              ) : (
                <div>
                  <p className="text-gray-500 text-sm">Click to upload image</p>
                  <p className="text-gray-600 text-xs mt-1">PNG, JPG, WebP — max 10MB</p>
                </div>
              )}
            </div>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFigmaFile} className="hidden" />
            {figmaFile && (
              <p className="text-xs text-gray-500 mt-1.5">{figmaFile.name} ({(figmaFile.size / 1024).toFixed(0)} KB)</p>
            )}
          </div>

          <div className="flex items-center justify-between p-4 rounded-lg border border-violet-800 bg-violet-950/30">
            <div>
              <p className="text-sm font-medium text-violet-300">TDD from design</p>
              <p className="text-xs text-violet-400 mt-0.5">
                Claude analyzes the design and writes tests that will fail until the UI is built — then pass.
              </p>
            </div>
            <button onClick={generateFigma} disabled={!figmaFile || loading}
              className="text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white px-4 py-2 rounded-md transition-colors shrink-0 ml-4">
              {loading ? 'Analyzing...' : 'Analyze Design'}
            </button>
          </div>
        </section>
      )}

      {/* ── Scan Route Code ── */}
      {tab === 'analyze' && (
        <section className="mb-6 space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Route to scan</label>
            <input value={route} onChange={(e) => setRoute(e.target.value)} placeholder="/photo-sessions"
              className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
          </div>
          <div className="flex items-center justify-between p-4 rounded-lg border border-violet-800 bg-violet-950/30">
            <div>
              <p className="text-sm font-medium text-violet-300">Local code analysis</p>
              <p className="text-xs text-violet-400 mt-0.5">Claude reads the source files from disk for the chosen project + route.</p>
            </div>
            <button onClick={() => generate('/api/analyze', { project, route })} disabled={!route || loading}
              className="text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white px-4 py-2 rounded-md transition-colors shrink-0 ml-4">
              {loading ? 'Analyzing...' : 'Analyze Route'}
            </button>
          </div>
        </section>
      )}

      {/* ── Manual ── */}
      {tab === 'manual' && (
        <section className="mb-6">
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Route</label>
              <input value={route} onChange={(e) => setRoute(e.target.value)} placeholder="/photo-sessions"
                className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
            </div>
          </div>
        </section>
      )}

      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

      {/* Generated name/description/route preview */}
      {(name || steps.length > 0) && (
        <section className="space-y-3 mb-6 p-4 rounded-lg border border-gray-800 bg-gray-900/50">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Workflow Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Photo Sessions - Happy Path"
                className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Route</label>
              <input value={route} onChange={(e) => setRoute(e.target.value)} placeholder="/photo-sessions"
                className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Description</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does this workflow test?"
              className="w-full bg-gray-900 border border-gray-700 text-gray-100 rounded-md px-3 py-2 text-sm placeholder-gray-600" />
          </div>
        </section>
      )}

      {/* Step editor */}
      {(steps.length > 0 || tab === 'manual') && (
        <section className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">
              Steps {steps.length > 0 && `(${steps.length})`}
            </h2>
            <button onClick={addStep}
              className="text-xs text-violet-400 hover:text-violet-300 border border-violet-700 hover:border-violet-500 px-3 py-1 rounded transition-colors">
              + Add Step
            </button>
          </div>

          {steps.length === 0 && (
            <p className="text-sm text-gray-600 text-center py-8 border border-dashed border-gray-800 rounded-lg">
              No steps yet.
            </p>
          )}

          <div className="space-y-2">
            {steps.map((step, i) => (
              <div key={i} className="p-4 rounded-lg border border-gray-800 bg-gray-900">
                <div className="flex items-start gap-3">
                  <div className="flex flex-col gap-1 mt-1 shrink-0">
                    <button onClick={() => moveStep(i, -1)} disabled={i === 0}
                      className="text-gray-700 hover:text-gray-400 disabled:opacity-20 text-xs">▲</button>
                    <span className="text-xs text-gray-600 text-center">{i + 1}</span>
                    <button onClick={() => moveStep(i, 1)} disabled={i === steps.length - 1}
                      className="text-gray-700 hover:text-gray-400 disabled:opacity-20 text-xs">▼</button>
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Type</label>
                      <select value={step.type} onChange={(e) => updateStep(i, 'type', e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs">
                        {STEP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Label</label>
                      <input value={step.label} onChange={(e) => updateStep(i, 'label', e.target.value)}
                        placeholder="Click submit button"
                        className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600" />
                    </div>
                    {(step.type === 'click' || step.type === 'fill' || step.type === 'select') && (
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Selector</label>
                        <input value={step.selector || ''} onChange={(e) => updateStep(i, 'selector', e.target.value)}
                          placeholder="text=Submit or input[name='email']"
                          className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600" />
                      </div>
                    )}
                    {(step.type === 'fill' || step.type === 'select') && (
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Value</label>
                        <input value={step.value || ''} onChange={(e) => updateStep(i, 'value', e.target.value)}
                          placeholder="Value to enter"
                          className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600" />
                      </div>
                    )}
                    {step.type === 'navigate' && (
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">URL path</label>
                        <input value={step.url || ''} onChange={(e) => updateStep(i, 'url', e.target.value)}
                          placeholder="/photo-sessions"
                          className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600" />
                      </div>
                    )}
                    {step.type === 'assert' && (
                      <div className="col-span-2">
                        <label className="block text-xs text-gray-500 mb-1">Assertion</label>
                        <input value={step.assertion || ''} onChange={(e) => updateStep(i, 'assertion', e.target.value)}
                          placeholder="text=Success  or  url contains /dashboard  or  visible=.toast"
                          className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600" />
                      </div>
                    )}
                    {step.type === 'wait' && (
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Wait (ms)</label>
                        <input type="number" value={step.waitMs || 1000} onChange={(e) => updateStep(i, 'waitMs', parseInt(e.target.value))}
                          className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs" />
                      </div>
                    )}
                  </div>

                  <button onClick={() => removeStep(i)}
                    className="text-gray-600 hover:text-red-400 text-sm mt-1 transition-colors shrink-0">✕</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Save */}
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={!canSave || saving}
          className="bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white px-6 py-2 rounded-md text-sm transition-colors">
          {saving ? 'Saving...' : 'Save Workflow'}
        </button>
        <button onClick={() => router.push('/workflows')}
          className="text-gray-400 hover:text-white px-4 py-2 rounded-md text-sm transition-colors">
          Cancel
        </button>
        {!canSave && steps.length > 0 && (
          <p className="text-xs text-gray-600">
            {!name && 'Name · '}{!route && 'Route · '}{!baseUrl && 'Base URL · '}required
          </p>
        )}
      </div>
    </div>
  )
}

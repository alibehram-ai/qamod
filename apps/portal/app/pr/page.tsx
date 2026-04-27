'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'

const STEP_TYPES = ['navigate', 'click', 'fill', 'assert', 'screenshot', 'wait', 'select']

interface Step {
  type: string
  label: string
  selector?: string
  value?: string
  url?: string
  assertion?: string
  waitMs?: number
}

interface PRMeta {
  name: string
  description: string
  route: string
  affectedRoutes?: string[]
  prUrl: string
  prNumber: string
  repo: string
  filesChanged: number
}

const STEP_TYPE_COLORS: Record<string, string> = {
  navigate: 'bg-blue-500/10 text-blue-400',
  click: 'bg-violet-500/10 text-violet-400',
  fill: 'bg-emerald-500/10 text-emerald-400',
  assert: 'bg-amber-500/10 text-amber-400',
  screenshot: 'bg-gray-500/10 text-gray-400',
  wait: 'bg-gray-500/10 text-gray-400',
  select: 'bg-emerald-500/10 text-emerald-400',
}

export default function PRTestPage() {
  const router = useRouter()

  // Form inputs
  const [prUrl, setPrUrl] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [token, setToken] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')

  // State
  const [analyzing, setAnalyzing] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [meta, setMeta] = useState<PRMeta | null>(null)
  const [steps, setSteps] = useState<Step[]>([])
  const [maxSteps, setMaxSteps] = useState(10)
  const [recordVideo, setRecordVideo] = useState(false)

  // Step editor helpers
  function addStep() { setSteps(s => [...s, { type: 'navigate', label: '' }]) }
  function removeStep(i: number) { setSteps(s => s.filter((_, idx) => idx !== i)) }
  function moveStep(i: number, dir: -1 | 1) {
    setSteps(s => {
      const u = [...s]; const t = i + dir
      if (t < 0 || t >= u.length) return s
      ;[u[i], u[t]] = [u[t], u[i]]; return u
    })
  }
  function updateStep(i: number, field: string, value: string | number) {
    setSteps(s => { const u = [...s]; u[i] = { ...u[i], [field]: value }; return u })
  }

  async function analyze() {
    if (!prUrl.trim() || !baseUrl.trim()) { setError('PR URL and Base URL are required'); return }
    setAnalyzing(true)
    setError('')
    setMeta(null)
    setSteps([])
    try {
      const res = await fetch('/api/pr-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prUrl: prUrl.trim(), baseUrl: baseUrl.trim(), token: token.trim() || undefined }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Analysis failed'); return }
      const { steps: generatedSteps, ...rest } = data
      setMeta(rest)
      setSteps(generatedSteps ?? [])
    } catch {
      setError('Connection failed')
    } finally {
      setAnalyzing(false)
    }
  }

  async function saveAndRun() {
    if (!meta || steps.length === 0) return
    setRunning(true)
    setError('')
    try {
      const wfRes = await fetch('/api/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: meta.name,
          description: meta.description,
          project: meta.repo,
          route: meta.route,
          baseUrl,
          steps,
        }),
      })
      const wf = await wfRes.json()
      if (!wfRes.ok) { setError(wf.error || 'Failed to save workflow'); return }

      const runRes = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflowId: wf.id,
          baseUrl,
          environment: 'staging',
          authEmail: authEmail || undefined,
          authPassword: authPassword || undefined,
        }),
      })
      const run = await runRes.json()
      if (!runRes.ok) { setError(run.error || 'Failed to start run'); return }

      router.push(`/runs/${run.id}`)
    } catch {
      setError('Connection failed')
    } finally {
      setRunning(false)
    }
  }

  async function runWithAI() {
    if (!meta) return
    setRunning(true)
    setError('')
    try {
      const goal = `Verify the changes from PR #${meta.prNumber} in ${meta.repo}. ${meta.description} Navigate to ${baseUrl}${meta.route} and confirm the UI changes are working correctly.`
      const res = await fetch('/api/vision-runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          baseUrl,
          authEmail: authEmail || undefined,
          authPassword: authPassword || undefined,
          maxSteps,
          recordVideo,
        }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Failed to start AI run'); return }
      router.push(`/vision-runs/${data.id}`)
    } catch {
      setError('Connection failed')
    } finally {
      setRunning(false)
    }
  }

  function reset() {
    setMeta(null); setSteps([]); setPrUrl(''); setBaseUrl('')
    setAuthEmail(''); setAuthPassword(''); setError('')
  }

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">PR Test Generator</h1>
        <p className="text-gray-400 mt-1 text-sm">
          Paste a GitHub PR URL — we'll analyze the diff and generate targeted tests for exactly what changed.
        </p>
      </div>

      {/* Input form */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">GitHub PR URL</label>
          <input
            type="url"
            value={prUrl}
            onChange={e => setPrUrl(e.target.value)}
            placeholder="https://github.com/org/repo/pull/123"
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-violet-500"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">Base URL to test against</label>
          <input
            type="url"
            value={baseUrl}
            onChange={e => setBaseUrl(e.target.value)}
            placeholder="https://staging.yourapp.com"
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-violet-500"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            GitHub Token <span className="text-gray-500 font-normal">(required for private repos)</span>
          </label>
          <input
            type="password"
            value={token}
            onChange={e => setToken(e.target.value)}
            placeholder="ghp_..."
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-violet-500"
          />
        </div>

        <div className="border-t border-gray-800 pt-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">
            UAT Account Credentials <span className="normal-case font-normal text-gray-600">— Playwright logs in before running tests</span>
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-300">Email</label>
              <input
                type="email"
                value={authEmail}
                onChange={e => setAuthEmail(e.target.value)}
                placeholder="test@example.com"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-violet-500"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-300">Password</label>
              <input
                type="password"
                value={authPassword}
                onChange={e => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>
        </div>

        {error && !meta && (
          <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>
        )}

        <button
          onClick={analyze}
          disabled={analyzing || !prUrl || !baseUrl}
          className="w-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg text-sm transition-colors"
        >
          {analyzing ? 'Analyzing diff...' : meta ? 'Re-analyze PR' : 'Analyze PR'}
        </button>
      </div>

      {/* Generated workflow */}
      {meta && (
        <div className="space-y-4">
          {/* PR metadata */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-semibold text-white">{meta.name}</h2>
                <p className="text-sm text-gray-400 mt-1">{meta.description}</p>
              </div>
              <a
                href={meta.prUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs text-violet-400 hover:text-violet-300 border border-violet-500/30 rounded px-2 py-1"
              >
                #{meta.prNumber} ↗
              </a>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="text-xs bg-gray-800 text-gray-400 rounded px-2 py-1">{meta.repo}</span>
              <span className="text-xs bg-gray-800 text-gray-400 rounded px-2 py-1">{meta.filesChanged} files changed</span>
              {(meta.affectedRoutes ?? []).map(r => (
                <span key={r} className="text-xs bg-blue-500/10 text-blue-400 rounded px-2 py-1">{r}</span>
              ))}
            </div>
          </div>

          {/* Step editor */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-800 flex items-center justify-between">
              <span className="text-sm font-medium text-gray-300">
                Steps <span className="text-gray-500">({steps.length})</span>
              </span>
              <button
                onClick={addStep}
                className="text-xs text-violet-400 hover:text-violet-300 border border-violet-700 hover:border-violet-500 px-3 py-1 rounded transition-colors"
              >
                + Add step
              </button>
            </div>

            <div className="divide-y divide-gray-800">
              {steps.map((step, i) => (
                <div key={i} className="p-4">
                  <div className="flex items-start gap-3">
                    {/* Reorder + index */}
                    <div className="flex flex-col items-center gap-1 mt-1 shrink-0">
                      <button onClick={() => moveStep(i, -1)} disabled={i === 0}
                        className="text-gray-700 hover:text-gray-400 disabled:opacity-20 text-xs leading-none">▲</button>
                      <span className="text-xs text-gray-600 font-mono">{i + 1}</span>
                      <button onClick={() => moveStep(i, 1)} disabled={i === steps.length - 1}
                        className="text-gray-700 hover:text-gray-400 disabled:opacity-20 text-xs leading-none">▼</button>
                    </div>

                    {/* Fields */}
                    <div className="flex-1 grid grid-cols-2 gap-2">
                      {/* Type */}
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Type</label>
                        <select
                          value={step.type}
                          onChange={e => updateStep(i, 'type', e.target.value)}
                          className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs"
                        >
                          {STEP_TYPES.map(t => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Label */}
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Label</label>
                        <input
                          value={step.label}
                          onChange={e => updateStep(i, 'label', e.target.value)}
                          placeholder="Describe this step"
                          className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600"
                        />
                      </div>

                      {/* URL — navigate */}
                      {step.type === 'navigate' && (
                        <div className="col-span-2">
                          <label className="block text-xs text-gray-500 mb-1">URL path</label>
                          <input
                            value={step.url || ''}
                            onChange={e => updateStep(i, 'url', e.target.value)}
                            placeholder="/my-booking/contract-change"
                            className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600 font-mono"
                          />
                        </div>
                      )}

                      {/* Selector — click / fill / select */}
                      {(step.type === 'click' || step.type === 'fill' || step.type === 'select') && (
                        <div className={step.type === 'click' ? 'col-span-2' : ''}>
                          <label className="block text-xs text-gray-500 mb-1">Selector</label>
                          <input
                            value={step.selector || ''}
                            onChange={e => updateStep(i, 'selector', e.target.value)}
                            placeholder="button:has-text('Continue')  or  input[name='email']"
                            className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600 font-mono"
                          />
                        </div>
                      )}

                      {/* Value — fill / select */}
                      {(step.type === 'fill' || step.type === 'select') && (
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">Value</label>
                          <input
                            value={step.value || ''}
                            onChange={e => updateStep(i, 'value', e.target.value)}
                            placeholder="Text to enter"
                            className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600"
                          />
                        </div>
                      )}

                      {/* Assertion */}
                      {step.type === 'assert' && (
                        <div className="col-span-2">
                          <label className="block text-xs text-gray-500 mb-1">Assertion</label>
                          <input
                            value={step.assertion || ''}
                            onChange={e => updateStep(i, 'assertion', e.target.value)}
                            placeholder="visible=.package-card  |  text=Package Selected  |  url contains /contract-change"
                            className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs placeholder-gray-600 font-mono"
                          />
                        </div>
                      )}

                      {/* Wait ms */}
                      {step.type === 'wait' && (
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">Duration (ms)</label>
                          <input
                            type="number"
                            value={step.waitMs ?? 1000}
                            onChange={e => updateStep(i, 'waitMs', parseInt(e.target.value))}
                            className="w-full bg-gray-800 border border-gray-700 text-gray-100 rounded px-2 py-1.5 text-xs"
                          />
                        </div>
                      )}
                    </div>

                    {/* Delete */}
                    <button
                      onClick={() => removeStep(i)}
                      className="text-gray-600 hover:text-red-400 text-sm mt-1 transition-colors shrink-0"
                      title="Remove step"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Read-only preview of the step below the editor */}
                  {(step.selector || step.url || step.assertion) && (
                    <div className="mt-2 ml-8 flex items-center gap-2">
                      <span className={cn(
                        'text-xs font-medium px-1.5 py-0.5 rounded',
                        STEP_TYPE_COLORS[step.type] ?? 'bg-gray-700 text-gray-300'
                      )}>
                        {step.type}
                      </span>
                      <span className="text-xs font-mono text-gray-500 truncate">
                        {step.url || step.selector || step.assertion}
                      </span>
                    </div>
                  )}
                </div>
              ))}

              {steps.length === 0 && (
                <div className="px-5 py-8 text-center text-sm text-gray-600">
                  No steps. Click "+ Add step" to build manually.
                </div>
              )}
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>
          )}

          {/* AI step budget */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-300">AI-Guided step budget</span>
                <span className="text-sm font-mono text-violet-400">{maxSteps} steps · ~${(maxSteps * 0.018).toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={5} max={20} step={1}
                value={maxSteps}
                onChange={e => setMaxSteps(Number(e.target.value))}
                className="w-full accent-violet-500"
              />
              <div className="flex justify-between text-xs text-gray-600 mt-1">
                <span>5 steps · ~$0.09</span>
                <span>20 steps · ~$0.36</span>
              </div>
            </div>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={recordVideo}
                onChange={e => setRecordVideo(e.target.checked)}
                className="w-4 h-4 rounded accent-violet-500"
              />
              <span className="text-sm text-gray-300">
                Record session video
                <span className="ml-1.5 text-gray-500 text-xs">.webm playback available after run completes</span>
              </span>
            </label>
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={saveAndRun}
              disabled={running || steps.length === 0}
              className="flex-1 bg-gray-700 hover:bg-gray-600 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg text-sm transition-colors"
            >
              {running ? 'Starting...' : 'Run Fixed Steps'}
            </button>
            <button
              onClick={runWithAI}
              disabled={running}
              className="flex-1 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg text-sm transition-colors"
            >
              {running ? 'Starting...' : '✦ AI-Guided Run'}
            </button>
            <button
              onClick={reset}
              className="px-4 py-2.5 text-sm text-gray-400 hover:text-white border border-gray-700 hover:border-gray-600 rounded-lg transition-colors"
            >
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

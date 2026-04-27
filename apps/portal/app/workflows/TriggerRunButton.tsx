'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'

const ENVIRONMENTS = ['staging', 'dev', 'prod']
const COST_PER_VISION_STEP = 0.018

export default function TriggerRunButton({
  workflowId,
  baseUrl,
  route,
  stepCount,
  workflowName,
  workflowDescription,
  savedAuthEmail,
  savedAuthPassword,
}: {
  workflowId: string
  baseUrl: string
  route: string
  stepCount: number
  workflowName: string
  workflowDescription?: string
  savedAuthEmail?: string
  savedAuthPassword?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [env, setEnv] = useState('staging')
  const [authEmail, setAuthEmail] = useState(savedAuthEmail ?? '')
  const [authPassword, setAuthPassword] = useState(savedAuthPassword ?? '')
  const [maxSteps, setMaxSteps] = useState(10)
  const panelRef = useRef<HTMLDivElement>(null)

  // Close on outside click
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  async function runFixed() {
    setLoading(true)
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflowId,
          environment: env,
          baseUrl,
          authEmail: authEmail || undefined,
          authPassword: authPassword || undefined,
        }),
      })
      const run = await res.json()
      router.push(`/runs/${run.id}`)
    } finally {
      setLoading(false)
    }
  }

  async function runAI() {
    setLoading(true)
    try {
      const detail = workflowDescription ? ` ${workflowDescription}` : ''
      const goal = `Test workflow "${workflowName}".${detail} You are already logged in. Navigate to ${baseUrl}${route} and verify the page and its features work correctly.`
      const res = await fetch('/api/vision-runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          baseUrl,
          authEmail: authEmail || undefined,
          authPassword: authPassword || undefined,
          maxSteps,
        }),
      })
      const run = await res.json()
      router.push(`/vision-runs/${run.id}`)
    } finally {
      setLoading(false)
    }
  }

  const fixedCost = '<$0.01'
  const aiCost = `~$${(maxSteps * COST_PER_VISION_STEP).toFixed(2)}`

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen(o => !o)}
        disabled={loading}
        className="text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white px-4 py-1.5 rounded-md transition-colors flex items-center gap-1.5"
      >
        {loading ? 'Starting…' : 'Run'}
        <span className="text-violet-300 text-xs">{open ? '▲' : '▾'}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-72 bg-gray-900 border border-gray-700 rounded-xl shadow-xl p-4 space-y-4">

          {/* Environment */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">Environment</label>
            <select
              value={env}
              onChange={e => setEnv(e.target.value)}
              className="w-full text-xs bg-gray-800 border border-gray-700 text-gray-300 rounded px-2 py-1.5"
            >
              {ENVIRONMENTS.map(e => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>

          {/* Credentials */}
          <div>
            <p className="text-xs text-gray-500 mb-2">UAT Credentials <span className="text-gray-600">(optional)</span></p>
            <div className="space-y-1.5">
              <input
                type="email"
                value={authEmail}
                onChange={e => setAuthEmail(e.target.value)}
                placeholder="email@example.com"
                className="w-full text-xs bg-gray-800 border border-gray-700 text-white rounded px-2 py-1.5 placeholder-gray-600 focus:outline-none focus:border-violet-500"
              />
              <input
                type="password"
                value={authPassword}
                onChange={e => setAuthPassword(e.target.value)}
                placeholder="password"
                className="w-full text-xs bg-gray-800 border border-gray-700 text-white rounded px-2 py-1.5 placeholder-gray-600 focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <div className="border-t border-gray-800" />

          {/* Fixed run */}
          <div>
            <button
              onClick={runFixed}
              disabled={loading}
              className="w-full text-sm bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-white font-medium py-2 rounded-lg transition-colors flex items-center justify-between px-3"
            >
              <span>▶ Run Fixed Steps</span>
              <span className="text-xs text-gray-400">{stepCount} steps · {fixedCost}</span>
            </button>
          </div>

          {/* AI run */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">AI step budget</span>
              <span className="text-xs font-mono text-violet-400">{maxSteps} steps · {aiCost}</span>
            </div>
            <input
              type="range"
              min={5} max={20} step={1}
              value={maxSteps}
              onChange={e => setMaxSteps(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
            <button
              onClick={runAI}
              disabled={loading}
              className="w-full text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-medium py-2 rounded-lg transition-colors flex items-center justify-between px-3"
            >
              <span>✦ Run as AI-Guided</span>
              <span className="text-xs text-violet-300">{aiCost}</span>
            </button>
          </div>

        </div>
      )}
    </div>
  )
}

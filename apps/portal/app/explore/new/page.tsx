'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function NewExplorationPage() {
  const router = useRouter()
  const [url, setUrl] = useState('')
  const [routeContext, setRouteContext] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function start() {
    if (!url) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/explorations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, routeContext: routeContext || undefined }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Failed to start'); return }
      router.push(`/explore/${data.id}`)
    } catch {
      setError('Connection failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold text-white mb-1">New Exploration</h1>
      <p className="text-gray-400 text-sm mb-8">
        Give the AI a URL. It will crawl every route, interact with the UI, check for network errors and console crashes, then write a bug report.
      </p>

      <div className="space-y-5">
        <div>
          <label className="block text-xs text-gray-400 mb-1.5">Target URL <span className="text-red-500">*</span></label>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://staging.com.au"
            className="w-full bg-gray-900 border border-gray-700 focus:border-violet-600 text-gray-100 rounded-md px-3 py-2.5 text-sm placeholder-gray-600 outline-none"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-400 mb-1.5">
            Route context <span className="text-gray-600">(optional but improves results)</span>
          </label>
          <textarea
            value={routeContext}
            onChange={(e) => setRouteContext(e.target.value)}
            rows={4}
            placeholder={`Describe what each route does, e.g:\n/ = client dashboard\n/photo-sessions = manage album selections\n/payments = view and pay invoices\n/account-settings = update profile`}
            className="w-full bg-gray-900 border border-gray-700 focus:border-violet-600 text-gray-100 rounded-md px-3 py-2.5 text-sm placeholder-gray-600 resize-none outline-none"
          />
          <p className="text-xs text-gray-600 mt-1.5">
            The more context you give, the better Claude can identify genuine bugs vs expected behaviour.
          </p>
        </div>

        <div className="p-4 rounded-lg border border-gray-800 bg-gray-900/50 text-xs text-gray-400 space-y-1.5">
          <p className="font-medium text-gray-300">What the AI will do:</p>
          <p>· Crawl all discoverable routes (capped at 20)</p>
          <p>· Check for console errors and JS crashes on each page</p>
          <p>· Monitor network calls — flag 4xx/5xx responses</p>
          <p>· Interact with visible buttons and forms</p>
          <p>· Capture a screenshot per route</p>
          <p>· Write a prioritised bug report with evidence</p>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex gap-3">
          <button
            onClick={start}
            disabled={!url || loading}
            className="bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white px-6 py-2.5 rounded-md text-sm transition-colors"
          >
            {loading ? 'Starting...' : 'Start Exploration'}
          </button>
          <button
            onClick={() => router.push('/explore')}
            className="text-gray-400 hover:text-white px-4 py-2 rounded-md text-sm transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

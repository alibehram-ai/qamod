'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function RerunButton({
  workflowId,
  environment,
  baseUrl,
}: {
  workflowId: string
  environment: string
  baseUrl: string
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function rerun() {
    setLoading(true)
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflowId, environment, baseUrl }),
      })
      const run = await res.json()
      router.push(`/runs/${run.id}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      onClick={rerun}
      disabled={loading}
      className="text-sm bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white px-4 py-1.5 rounded-md transition-colors"
    >
      {loading ? 'Starting...' : 'Rerun'}
    </button>
  )
}

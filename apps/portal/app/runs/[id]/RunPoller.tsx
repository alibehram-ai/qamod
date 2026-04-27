'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function RunPoller({ runId }: { runId: string }) {
  const router = useRouter()

  useEffect(() => {
    const interval = setInterval(async () => {
      const res = await fetch(`/api/runs/${runId}`)
      if (!res.ok) return
      const run = await res.json()
      router.refresh()
      if (run.status !== 'PENDING' && run.status !== 'RUNNING') {
        clearInterval(interval)
      }
    }, 3000)

    return () => clearInterval(interval)
  }, [runId, router])

  return (
    <div className="mb-6 flex items-center gap-3 text-sm text-blue-400">
      <span className="inline-block w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
      Run in progress — refreshing every 3 seconds...
    </div>
  )
}

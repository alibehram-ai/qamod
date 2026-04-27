'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function ExplorePoller({ explorationId }: { explorationId: string }) {
  const router = useRouter()

  useEffect(() => {
    const interval = setInterval(async () => {
      const res = await fetch(`/api/explorations/${explorationId}`)
      if (!res.ok) return
      const data = await res.json()
      router.refresh()
      if (data.status === 'COMPLETED' || data.status === 'FAILED') {
        clearInterval(interval)
      }
    }, 4000)
    return () => clearInterval(interval)
  }, [explorationId, router])

  return (
    <div className="mb-6 flex items-center gap-3 text-sm text-blue-400">
      <span className="inline-block w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
      AI is exploring your site — crawling routes and checking for bugs...
    </div>
  )
}

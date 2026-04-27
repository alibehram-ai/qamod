'use client'

import { useEffect, useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

interface Props {
  runId: string
  status: string
  stepCount: number
}

export default function VisionPoller({ runId, status, stepCount }: Props) {
  const router = useRouter()
  const [autoScroll, setAutoScroll] = useState(true)
  const [hasNewSteps, setHasNewSteps] = useState(false)
  const prevStepCount = useRef(stepCount)
  const isLive = status !== 'PASSED' && status !== 'FAILED' && status !== 'CANCELLED'

  // Detect if user has scrolled up
  useEffect(() => {
    const onScroll = () => {
      const distFromBottom = document.body.scrollHeight - window.scrollY - window.innerHeight
      setAutoScroll(distFromBottom < 120)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Track new steps arriving while user is scrolled up
  useEffect(() => {
    if (stepCount > prevStepCount.current && !autoScroll) {
      setHasNewSteps(true)
    }
    prevStepCount.current = stepCount
  }, [stepCount, autoScroll])

  // Auto-scroll to bottom when new steps arrive and user is at bottom
  useEffect(() => {
    if (autoScroll && stepCount > 0) {
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
      setHasNewSteps(false)
    }
  }, [stepCount, autoScroll])

  // Poll for updates
  const poll = useCallback(() => {
    router.refresh()
  }, [router])

  useEffect(() => {
    if (!isLive) return
    const t = setInterval(poll, 3000)
    return () => clearInterval(t)
  }, [isLive, poll])

  function jumpToBottom() {
    setAutoScroll(true)
    setHasNewSteps(false)
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  }

  if (!isLive || !hasNewSteps) return null

  return (
    <button
      onClick={jumpToBottom}
      className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium px-4 py-2.5 rounded-full shadow-lg transition-colors"
    >
      <span className="animate-bounce">↓</span>
      New steps
    </button>
  )
}

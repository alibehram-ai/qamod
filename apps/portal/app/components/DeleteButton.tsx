'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function DeleteButton({
  endpoint,
  redirectTo,
  label = 'Delete',
}: {
  endpoint: string
  redirectTo: string
  label?: string
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleDelete() {
    setLoading(true)
    try {
      await fetch(endpoint, { method: 'DELETE' })
      router.push(redirectTo)
      router.refresh()
    } finally {
      setLoading(false)
      setConfirming(false)
    }
  }

  if (confirming) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-400">Sure?</span>
        <button
          onClick={handleDelete}
          disabled={loading}
          className="text-xs bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white px-3 py-1.5 rounded-md transition-colors"
        >
          {loading ? 'Deleting…' : 'Yes, delete'}
        </button>
        <button
          onClick={() => setConfirming(false)}
          className="text-xs text-gray-500 hover:text-gray-300 px-2 py-1.5"
        >
          Cancel
        </button>
      </div>
    )
  }

  return (
    <button
      onClick={() => setConfirming(true)}
      className="text-xs text-gray-600 hover:text-red-400 px-2 py-1.5 rounded transition-colors"
    >
      {label}
    </button>
  )
}

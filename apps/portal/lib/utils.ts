import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDuration(ms: number | null | undefined): string {
  if (!ms) return '-'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

export function statusColor(status: string) {
  return {
    PASSED: 'text-green-600 bg-green-50 border-green-200',
    FAILED: 'text-red-600 bg-red-50 border-red-200',
    RUNNING: 'text-blue-600 bg-blue-50 border-blue-200',
    PENDING: 'text-gray-500 bg-gray-50 border-gray-200',
    CANCELLED: 'text-yellow-600 bg-yellow-50 border-yellow-200',
    SKIPPED: 'text-gray-400 bg-gray-50 border-gray-100',
  }[status] || 'text-gray-500 bg-gray-50 border-gray-200'
}

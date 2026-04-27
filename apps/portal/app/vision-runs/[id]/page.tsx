import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { cn, statusColor, formatDuration } from '@/lib/utils'
import VisionPoller from './VisionPoller'
import DeleteButton from '../../components/DeleteButton'

const ACTION_COLORS: Record<string, string> = {
  navigate: 'bg-blue-500/10 text-blue-400',
  click: 'bg-violet-500/10 text-violet-400',
  fill: 'bg-emerald-500/10 text-emerald-400',
  wait: 'bg-gray-500/10 text-gray-400',
  done: 'bg-green-500/10 text-green-400',
  failed: 'bg-red-500/10 text-red-400',
  scroll: 'bg-orange-500/10 text-orange-400',
}

export default async function VisionRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let run: any
  try {
    run = await prisma.visionRun.findUniqueOrThrow({
      where: { id },
      include: { steps: { orderBy: { order: 'asc' } } },
    })
  } catch {
    notFound()
  }

  const isLive = run.status === 'PENDING' || run.status === 'RUNNING'

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <VisionPoller runId={id} status={run.status} stepCount={run.steps.length} />

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className={cn('text-xs font-medium px-2 py-0.5 rounded-full', statusColor(run.status))}>
              {run.status}
            </span>
            {isLive && (
              <span className="text-xs text-violet-400 animate-pulse">AI agent running…</span>
            )}
          </div>
          <h1 className="text-xl font-bold text-white">AI-Guided Run</h1>
          <p className="text-sm text-gray-400 mt-1">{run.baseUrl}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="text-right text-xs text-gray-500">
            <div>{run.steps.length} steps taken</div>
            {run.completedAt && run.startedAt && (
              <div className="mt-0.5">{formatDuration(new Date(run.completedAt).getTime() - new Date(run.startedAt).getTime())}</div>
            )}
          </div>
          <DeleteButton endpoint={`/api/vision-runs/${id}`} redirectTo="/" />
        </div>
      </div>

      {/* Goal */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Goal</p>
        <p className="text-sm text-gray-200 leading-relaxed">{run.goal}</p>
      </div>

      {/* Summary */}
      {run.summary && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Summary</p>
          <p className="text-sm text-gray-300 leading-relaxed">{run.summary}</p>
        </div>
      )}

      {/* Session video */}
      {run.recordVideo && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-800">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Session Recording</p>
          </div>
          {run.videoUrl ? (
            <div className="p-4">
              <video controls src={run.videoUrl} className="w-full rounded" />
            </div>
          ) : (
            <div className="px-5 py-6 text-sm text-gray-500">
              {isLive ? 'Video will be available once the run completes.' : 'Video unavailable.'}
            </div>
          )}
        </div>
      )}

      {/* Steps */}
      {run.steps.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Agent actions</h2>
          {run.steps.map((step: any) => (
            <div key={step.id} className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 flex items-center gap-3 border-b border-gray-800">
                <span className="text-xs font-mono text-gray-600 w-5">{step.order + 1}</span>
                <span className={cn(
                  'text-xs font-medium px-2 py-0.5 rounded',
                  ACTION_COLORS[step.action] ?? 'bg-gray-700 text-gray-300'
                )}>
                  {step.action}
                </span>
                {step.currentUrl && (
                  <span className="text-xs font-mono text-gray-500 truncate">{step.currentUrl}</span>
                )}
              </div>

              {step.reasoning && (
                <div className="px-4 py-3 text-sm text-gray-400 leading-relaxed border-b border-gray-800/50">
                  {step.reasoning}
                </div>
              )}

              {(step.selector || step.url || step.value) && (
                <div className="px-4 py-2 flex flex-wrap gap-3 text-xs font-mono border-b border-gray-800/50">
                  {step.url && <span className="text-blue-400">{step.url}</span>}
                  {step.selector && <span className="text-violet-400">{step.selector}</span>}
                  {step.value && <span className="text-emerald-400">"{step.value}"</span>}
                </div>
              )}

              {step.screenshotUrl && (
                <img
                  src={step.screenshotUrl}
                  alt={`Step ${step.order + 1}`}
                  className="w-full"
                />
              )}
            </div>
          ))}
        </div>
      )}

      {isLive && run.steps.length === 0 && (
        <div className="text-center py-16 text-gray-600 text-sm">
          Agent is starting up…
        </div>
      )}
    </div>
  )
}

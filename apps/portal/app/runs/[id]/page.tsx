import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { statusColor, formatDuration } from '@/lib/utils'
import Link from 'next/link'
import RunPoller from './RunPoller'
import RerunButton from './RerunButton'
import DeleteButton from '../../components/DeleteButton'

export const dynamic = 'force-dynamic'

export default async function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const run = await prisma.run.findUnique({
    where: { id },
    include: {
      workflow: true,
      steps: { orderBy: { order: 'asc' } },
    },
  })

  if (!run) notFound()

  const isLive = run.status === 'PENDING' || run.status === 'RUNNING'

  return (
    <div className="max-w-4xl">
      {/* Header */}
      <div className="flex items-start gap-4 mb-8">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-1">
            <Link href="/workflows" className="text-gray-500 hover:text-gray-300 text-sm">
              ← {run.workflow.name}
            </Link>
          </div>
          <h1 className="text-xl font-bold text-white">Run Detail</h1>
          <div className="flex items-center gap-3 mt-2 text-xs text-gray-500">
            <span>{run.workflow.project}</span>
            <span>·</span>
            <span>{run.workflow.route}</span>
            <span>·</span>
            <span className="capitalize">{run.environment}</span>
            <span>·</span>
            <span>{new Date(run.createdAt).toLocaleString()}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-sm font-medium px-3 py-1.5 rounded border ${statusColor(run.status)}`}>
            {run.status}
          </span>
          <RerunButton
            workflowId={run.workflowId}
            environment={run.environment}
            baseUrl={run.workflow.baseUrl}
          />
          <DeleteButton
            endpoint={`/api/runs/${run.id}`}
            redirectTo="/"
          />
        </div>
      </div>

      {/* AI Summary */}
      {run.summary && (
        <div className="mb-6 p-4 rounded-lg border border-gray-700 bg-gray-900">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">AI Summary</p>
          <p className="text-sm text-gray-200 whitespace-pre-wrap">{run.summary}</p>
        </div>
      )}

      {/* Live polling if still running */}
      {isLive && <RunPoller runId={run.id} />}

      {/* Steps */}
      <div className="space-y-3">
        {run.steps.map((step) => (
          <div
            key={step.id}
            className={`rounded-lg border overflow-hidden ${
              step.status === 'FAILED'
                ? 'border-red-800'
                : step.status === 'PASSED'
                ? 'border-gray-700'
                : 'border-gray-800'
            } bg-gray-900`}
          >
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="text-xs text-gray-600 w-5 shrink-0">{step.order + 1}</span>
              <span className={`text-xs px-2 py-0.5 rounded border shrink-0 ${statusColor(step.status)}`}>
                {step.status}
              </span>
              <span className="flex-1 text-sm text-gray-200">{step.label}</span>
              {step.durationMs != null && (
                <span className="text-xs text-gray-500 shrink-0">{formatDuration(step.durationMs)}</span>
              )}
            </div>

            {step.error && (
              <div className="px-4 py-3 border-t border-red-900 bg-red-950/30">
                <p className="text-xs text-red-400 font-mono whitespace-pre-wrap">{step.error}</p>
              </div>
            )}

            {step.screenshotUrl && (
              <div className="border-t border-gray-800">
                <img
                  src={step.screenshotUrl}
                  alt={`Screenshot: ${step.label}`}
                  className="w-full rounded-b-lg"
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

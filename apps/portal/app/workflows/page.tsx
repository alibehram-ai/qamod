import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { statusColor } from '@/lib/utils'
import TriggerRunButton from './TriggerRunButton'
import DeleteButton from '../components/DeleteButton'

export const dynamic = 'force-dynamic'

export default async function WorkflowsPage() {
  const workflows = await prisma.workflow.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { runs: true } },
      runs: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { status: true, id: true },
      },
    },
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Workflows</h1>
          <p className="text-gray-400 text-sm mt-1">{workflows.length} workflows defined</p>
        </div>
        <Link
          href="/workflows/new"
          className="text-sm bg-violet-600 hover:bg-violet-500 text-white px-4 py-2 rounded-md transition-colors"
        >
          + New Workflow
        </Link>
      </div>

      {workflows.length === 0 ? (
        <div className="text-center py-24 text-gray-500">
          <p className="text-lg">No workflows yet.</p>
          <p className="text-sm mt-2">
            <Link href="/workflows/new" className="text-violet-400 hover:underline">
              Create your first workflow
            </Link>
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {workflows.map((wf) => {
            const lastRun = wf.runs[0]
            const stepCount = (wf.steps as any[]).length
            return (
              <div key={wf.id} className="p-5 rounded-lg border border-gray-800 bg-gray-900">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <h2 className="text-base font-semibold text-white">{wf.name}</h2>
                    {wf.description && (
                      <p className="text-sm text-gray-400 mt-1">{wf.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-gray-500">
                      <span className="bg-gray-800 px-2 py-0.5 rounded">{wf.project}</span>
                      <span>{wf.route}</span>
                      <span>{stepCount} steps</span>
                      <span>{wf._count.runs} runs</span>
                      {/* Budget badges */}
                      <span className="text-gray-600">·</span>
                      <span className="text-gray-600">Fixed: &lt;$0.01</span>
                      <span className="text-violet-500">AI: ~${(10 * 0.018).toFixed(2)} avg</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {lastRun && (
                      <Link
                        href={`/runs/${lastRun.id}`}
                        className={`text-xs px-2.5 py-1 rounded border ${statusColor(lastRun.status)}`}
                      >
                        Last: {lastRun.status}
                      </Link>
                    )}
                    <DeleteButton
                      endpoint={`/api/workflows/${wf.id}`}
                      redirectTo="/workflows"
                      label="Delete"
                    />
                    <TriggerRunButton
                      workflowId={wf.id}
                      baseUrl={wf.baseUrl}
                      route={wf.route}
                      stepCount={stepCount}
                      workflowName={wf.name}
                      workflowDescription={wf.description ?? undefined}
                      savedAuthEmail={wf.authEmail ?? undefined}
                      savedAuthPassword={wf.authPassword ?? undefined}
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

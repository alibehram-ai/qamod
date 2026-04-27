import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { statusColor } from '@/lib/utils'
import DeleteButton from './components/DeleteButton'

export const dynamic = 'force-dynamic'

export default async function RunsPage() {
  const [fixedRuns, visionRuns] = await Promise.all([
    prisma.run.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        workflow: { select: { name: true, project: true, route: true } },
        steps: { select: { status: true } },
      },
    }),
    prisma.visionRun.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { _count: { select: { steps: true } } },
    }),
  ])

  type RunRow = {
    id: string
    href: string
    status: string
    name: string
    subtitle: string
    meta: string
    stepInfo: string
    createdAt: Date
    kind: 'fixed' | 'vision'
  }

  const rows: RunRow[] = [
    ...fixedRuns.map((r) => {
      const passed = r.steps.filter((s) => s.status === 'PASSED').length
      return {
        id: r.id,
        href: `/runs/${r.id}`,
        status: r.status,
        name: r.workflow.name,
        subtitle: `${r.workflow.project} · ${r.workflow.route}`,
        meta: r.environment,
        stepInfo: `${passed}/${r.steps.length} steps`,
        createdAt: r.createdAt,
        kind: 'fixed' as const,
      }
    }),
    ...visionRuns.map((r) => ({
      id: r.id,
      href: `/vision-runs/${r.id}`,
      status: r.status,
      name: r.goal.length > 80 ? r.goal.slice(0, 80) + '…' : r.goal,
      subtitle: r.baseUrl,
      meta: 'AI-guided',
      stepInfo: `${r._count.steps} actions`,
      createdAt: r.createdAt,
      kind: 'vision' as const,
    })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Recent Runs</h1>
          <p className="text-gray-400 text-sm mt-1">Fixed workflow runs and AI-guided vision runs</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="text-center py-24 text-gray-500">
          <p className="text-lg">No runs yet.</p>
          <p className="text-sm mt-2">
            Go to{' '}
            <Link href="/workflows" className="text-violet-400 hover:underline">Workflows</Link>
            {' '}or{' '}
            <Link href="/pr" className="text-violet-400 hover:underline">PR Tests</Link>
            {' '}to start your first run.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div
              key={`${row.kind}-${row.id}`}
              className="flex items-center gap-2 rounded-lg border border-gray-800 hover:border-gray-700 bg-gray-900 transition-all group"
            >
              <Link
                href={row.href}
                className="flex items-center gap-4 flex-1 min-w-0 p-4"
              >
                <span className={`text-xs font-medium px-2.5 py-1 rounded border shrink-0 ${statusColor(row.status)}`}>
                  {row.status}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {row.kind === 'vision' && (
                      <span className="shrink-0 text-xs font-medium px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-400 border border-violet-500/20">
                        ✦ AI
                      </span>
                    )}
                    <p className="text-sm font-medium text-white truncate">{row.name}</p>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5 truncate">{row.subtitle}</p>
                </div>

                <div className="text-xs text-gray-400 text-right shrink-0">
                  <p>{row.meta}</p>
                  <p className="mt-0.5">{row.stepInfo}</p>
                </div>

                <div className="text-xs text-gray-600 shrink-0">
                  {new Date(row.createdAt).toLocaleDateString()}
                </div>
              </Link>
              <div className="pr-3 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                <DeleteButton
                  endpoint={`/api/${row.kind === 'vision' ? 'vision-runs' : 'runs'}/${row.id}`}
                  redirectTo="/"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

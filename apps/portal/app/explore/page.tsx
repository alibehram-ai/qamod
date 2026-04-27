import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { statusColor } from '@/lib/utils'

export const dynamic = 'force-dynamic'

const findingColors: Record<string, string> = {
  BUG: 'text-red-400',
  WARNING: 'text-yellow-400',
  INFO: 'text-blue-400',
}

export default async function ExplorePage() {
  const explorations = await prisma.exploration.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { _count: { select: { findings: true } }, findings: { select: { type: true } } },
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Explorations</h1>
          <p className="text-gray-400 text-sm mt-1">AI bug-hunting runs across your environments</p>
        </div>
        <Link
          href="/explore/new"
          className="text-sm bg-violet-600 hover:bg-violet-500 text-white px-4 py-2 rounded-md transition-colors"
        >
          + New Exploration
        </Link>
      </div>

      {explorations.length === 0 ? (
        <div className="text-center py-24 text-gray-500">
          <p className="text-lg">No explorations yet.</p>
          <p className="text-sm mt-2">
            <Link href="/explore/new" className="text-violet-400 hover:underline">
              Start your first exploration
            </Link>{' '}
            — give a URL and let AI find bugs.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {explorations.map((exp) => {
            const bugs = exp.findings.filter((f) => f.type === 'BUG').length
            const warnings = exp.findings.filter((f) => f.type === 'WARNING').length
            const infos = exp.findings.filter((f) => f.type === 'INFO').length
            return (
              <Link
                key={exp.id}
                href={`/explore/${exp.id}`}
                className="flex items-center gap-4 p-4 rounded-lg border border-gray-800 hover:border-gray-600 bg-gray-900 hover:bg-gray-800 transition-all"
              >
                <span className={`text-xs font-medium px-2.5 py-1 rounded border shrink-0 ${statusColor(exp.status)}`}>
                  {exp.status}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white truncate">{exp.url}</p>
                  {exp.routeContext && (
                    <p className="text-xs text-gray-500 mt-0.5 truncate">{exp.routeContext}</p>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs shrink-0">
                  {bugs > 0 && <span className="text-red-400">{bugs} bug{bugs !== 1 ? 's' : ''}</span>}
                  {warnings > 0 && <span className="text-yellow-400">{warnings} warning{warnings !== 1 ? 's' : ''}</span>}
                  {infos > 0 && <span className="text-blue-400">{infos} info</span>}
                  {exp._count.findings === 0 && <span className="text-gray-600">no findings</span>}
                </div>
                <span className="text-xs text-gray-600 shrink-0">
                  {new Date(exp.createdAt).toLocaleDateString()}
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}

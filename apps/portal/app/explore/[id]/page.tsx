import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { statusColor } from '@/lib/utils'
import Link from 'next/link'
import ExplorePoller from './ExplorePoller'

export const dynamic = 'force-dynamic'

const findingBadge: Record<string, string> = {
  BUG: 'text-red-400 bg-red-950/50 border-red-800',
  WARNING: 'text-yellow-400 bg-yellow-950/50 border-yellow-800',
  INFO: 'text-blue-400 bg-blue-950/50 border-blue-800',
}

export default async function ExplorationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const exploration = await prisma.exploration.findUnique({
    where: { id },
    include: { findings: { orderBy: [{ type: 'asc' }, { createdAt: 'asc' }] } },
  })
  if (!exploration) notFound()

  const isLive = exploration.status === 'PENDING' || exploration.status === 'RUNNING'
  const bugs = exploration.findings.filter((f) => f.type === 'BUG')
  const warnings = exploration.findings.filter((f) => f.type === 'WARNING')
  const infos = exploration.findings.filter((f) => f.type === 'INFO')

  return (
    <div className="max-w-4xl">
      {/* Header */}
      <div className="flex items-start gap-4 mb-8">
        <div className="flex-1">
          <Link href="/explore" className="text-gray-500 hover:text-gray-300 text-sm">
            ← Explorations
          </Link>
          <h1 className="text-xl font-bold text-white mt-1 break-all">{exploration.url}</h1>
          {exploration.routeContext && (
            <p className="text-xs text-gray-500 mt-2 whitespace-pre-line">{exploration.routeContext}</p>
          )}
          <p className="text-xs text-gray-600 mt-2">{new Date(exploration.createdAt).toLocaleString()}</p>
        </div>
        <span className={`text-sm font-medium px-3 py-1.5 rounded border shrink-0 ${statusColor(exploration.status)}`}>
          {exploration.status}
        </span>
      </div>

      {isLive && <ExplorePoller explorationId={exploration.id} />}

      {/* Stats */}
      {exploration.findings.length > 0 && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="p-4 rounded-lg border border-red-900 bg-red-950/20 text-center">
            <p className="text-2xl font-bold text-red-400">{bugs.length}</p>
            <p className="text-xs text-red-500 mt-1">Bugs</p>
          </div>
          <div className="p-4 rounded-lg border border-yellow-900 bg-yellow-950/20 text-center">
            <p className="text-2xl font-bold text-yellow-400">{warnings.length}</p>
            <p className="text-xs text-yellow-500 mt-1">Warnings</p>
          </div>
          <div className="p-4 rounded-lg border border-blue-900 bg-blue-950/20 text-center">
            <p className="text-2xl font-bold text-blue-400">{infos.length}</p>
            <p className="text-xs text-blue-500 mt-1">Info</p>
          </div>
        </div>
      )}

      {/* AI Summary */}
      {exploration.summary && (
        <div className="mb-6 p-4 rounded-lg border border-gray-700 bg-gray-900">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">AI Summary</p>
          <p className="text-sm text-gray-200 whitespace-pre-wrap">{exploration.summary}</p>
        </div>
      )}

      {/* Findings */}
      {exploration.findings.length === 0 && !isLive && (
        <div className="text-center py-16 text-gray-500">
          <p>No findings recorded for this exploration.</p>
        </div>
      )}

      <div className="space-y-4">
        {exploration.findings.map((finding) => (
          <div
            key={finding.id}
            className={`rounded-lg border overflow-hidden ${findingBadge[finding.type].includes('red') ? 'border-red-800' : finding.type === 'WARNING' ? 'border-yellow-800' : 'border-blue-800'} bg-gray-900`}
          >
            <div className="flex items-start gap-3 p-4">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded border shrink-0 mt-0.5 ${findingBadge[finding.type]}`}>
                {finding.type}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{finding.title}</p>
                  <code className="text-xs text-gray-500 shrink-0">{finding.route}</code>
                </div>
                <p className="text-sm text-gray-300 mt-1.5">{finding.description}</p>
                {finding.evidence && (
                  <details className="mt-3">
                    <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-300">
                      Show evidence
                    </summary>
                    <pre className="mt-2 text-xs text-gray-400 bg-gray-950 rounded p-3 overflow-x-auto whitespace-pre-wrap">
                      {finding.evidence}
                    </pre>
                  </details>
                )}
              </div>
            </div>
            {finding.screenshotUrl && (
              <div className="border-t border-gray-800">
                <img src={finding.screenshotUrl} alt={finding.title} className="w-full" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { exploreQueue } from '@/lib/queue'

export async function GET() {
  const explorations = await prisma.exploration.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { _count: { select: { findings: true } } },
  })
  return NextResponse.json(explorations)
}

export async function POST(req: NextRequest) {
  const { url, routeContext } = await req.json()
  if (!url) return NextResponse.json({ error: 'url is required' }, { status: 400 })

  const exploration = await prisma.exploration.create({
    data: { url, routeContext, status: 'PENDING' },
  })

  await exploreQueue.add(
    'explore-site',
    { explorationId: exploration.id, url, routeContext },
    { attempts: 1, timeout: 300_000 }
  )

  return NextResponse.json(exploration, { status: 201 })
}

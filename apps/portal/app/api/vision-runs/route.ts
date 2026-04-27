import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { visionQueue } from '@/lib/queue'

export async function GET() {
  const runs = await prisma.visionRun.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { _count: { select: { steps: true } } },
  })
  return NextResponse.json(runs)
}

export async function POST(req: NextRequest) {
  const { goal, baseUrl, authEmail, authPassword, maxSteps, recordVideo } = await req.json()
  if (!goal) return NextResponse.json({ error: 'goal is required' }, { status: 400 })
  if (!baseUrl) return NextResponse.json({ error: 'baseUrl is required' }, { status: 400 })

  const run = await prisma.visionRun.create({
    data: { goal, baseUrl, status: 'PENDING', recordVideo: !!recordVideo },
  })

  await visionQueue.add('vision-run', {
    visionRunId: run.id,
    goal,
    baseUrl,
    authEmail: authEmail || undefined,
    authPassword: authPassword || undefined,
    maxSteps: maxSteps || 15,
    recordVideo: !!recordVideo,
  }, { attempts: 1 })

  return NextResponse.json(run, { status: 201 })
}

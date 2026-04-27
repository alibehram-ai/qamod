import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { runQueue } from '@/lib/queue'

export async function GET() {
  const runs = await prisma.run.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: {
      workflow: { select: { name: true, project: true, route: true } },
      _count: { select: { steps: true } },
    },
  })
  return NextResponse.json(runs)
}

export async function POST(req: NextRequest) {
  const body = await req.json()

  const workflow = await prisma.workflow.findUniqueOrThrow({
    where: { id: body.workflowId },
  })

  const environment = body.environment || 'staging'
  const baseUrl = body.baseUrl || workflow.baseUrl
  const authEmail: string | undefined = body.authEmail || undefined
  const authPassword: string | undefined = body.authPassword || undefined

  // Create the run record
  const run = await prisma.run.create({
    data: {
      workflowId: workflow.id,
      environment,
      status: 'PENDING',
      steps: {
        create: (workflow.steps as any[]).map((step: any, i: number) => ({
          order: i,
          label: step.label,
          status: 'PENDING',
        })),
      },
    },
    include: { steps: true },
  })

  // Enqueue the job for the worker
  await runQueue.add(
    'run-workflow',
    {
      runId: run.id,
      workflowId: workflow.id,
      environment,
      baseUrl,
      steps: workflow.steps,
      authEmail,
      authPassword,
    },
    { attempts: 1 }
  )

  return NextResponse.json(run, { status: 201 })
}

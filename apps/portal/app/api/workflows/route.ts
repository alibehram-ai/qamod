import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const workflows = await prisma.workflow.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { runs: true } },
      runs: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { status: true, createdAt: true },
      },
    },
  })
  return NextResponse.json(workflows)
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const workflow = await prisma.workflow.create({
    data: {
      name: body.name,
      description: body.description,
      project: body.project,
      route: body.route,
      baseUrl: body.baseUrl,
      steps: body.steps,
      authEmail: body.authEmail || null,
      authPassword: body.authPassword || null,
    },
  })
  return NextResponse.json(workflow, { status: 201 })
}

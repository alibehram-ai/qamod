import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const run = await prisma.run.findUniqueOrThrow({
    where: { id },
    include: {
      workflow: true,
      steps: { orderBy: { order: 'asc' } },
    },
  })
  return NextResponse.json(run)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await prisma.run.delete({ where: { id } })
  return new NextResponse(null, { status: 204 })
}

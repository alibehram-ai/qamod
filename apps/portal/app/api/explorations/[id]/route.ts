import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const exploration = await prisma.exploration.findUniqueOrThrow({
    where: { id },
    include: { findings: { orderBy: [{ type: 'asc' }, { createdAt: 'asc' }] } },
  })
  return NextResponse.json(exploration)
}

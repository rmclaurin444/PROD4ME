import { NextResponse } from 'next/server'
import { processPendingPreviews } from '@/lib/preview/build'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Cron: build full-length preview derivatives + pinned slot 0 for uploaded beats.
 * Protected with `Authorization: Bearer ${CRON_SECRET}`. Run every few minutes.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await processPendingPreviews({ limit: 20, concurrency: 4 })
    return NextResponse.json(result)
  } catch (error) {
    console.error('Preview build cron error:', error)
    return NextResponse.json({ error: 'Preview build failed' }, { status: 500 })
  }
}

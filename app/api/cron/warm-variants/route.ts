import { NextResponse } from 'next/server'
import { processPreviewWarmJobs } from '@/lib/preview/warm'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Cron: warm cold preview variants in the background at concurrency 2.
 * Protected with `Authorization: Bearer ${CRON_SECRET}`. Run every minute.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await processPreviewWarmJobs({ limit: 10, concurrency: 2 })
    return NextResponse.json(result)
  } catch (error) {
    console.error('Variant warm cron error:', error)
    return NextResponse.json({ error: 'Variant warm failed' }, { status: 500 })
  }
}

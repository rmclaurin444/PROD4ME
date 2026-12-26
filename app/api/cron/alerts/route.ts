import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendAlert } from '@/lib/alerts'
import { getJobBacklog, QUEUE_NAMES } from '@/lib/jobs/queue'

export const dynamic = 'force-dynamic'

/**
 * Operational alert sweep (cron, every 5 minutes). Checks database
 * connection usage and pg-boss job backlog / failed refund jobs. Error-rate
 * and p95-latency alerts are configured on the platform log/metrics alerts
 * (documented in DEPLOY.md) because they are aggregated across instances.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const alerts: string[] = []
    const [connRows, maxRows] = await Promise.all([
      prisma.$queryRaw<Array<{ n: number }>>`
        SELECT COUNT(*)::int AS n
        FROM pg_stat_activity
        WHERE datname = current_database()`,
      prisma.$queryRaw<Array<{ n: number }>>`
        SELECT current_setting('max_connections')::int AS n`,
    ])
    const connections = Number(connRows[0]?.n ?? 0)
    const maxConnections = Number(maxRows[0]?.n ?? 100)
    const pct = Number(process.env.ALERT_DB_CONNECTION_PCT ?? '80')
    if (maxConnections > 0 && connections >= (maxConnections * pct) / 100) {
      alerts.push('db_connections')
      await sendAlert({
        kind: 'db_connections',
        message: `Database connections at ${connections}/${maxConnections}`,
        details: { connections, maxConnections, thresholdPct: pct },
      })
    }

    const backlog = await getJobBacklog()
    const backlogThreshold = Number(process.env.ALERT_JOB_BACKLOG_THRESHOLD ?? '500')
    const totalBacklog = backlog.reduce((sum, queue) => sum + queue.queued + queue.active, 0)
    if (totalBacklog >= backlogThreshold) {
      alerts.push('job_backlog')
      await sendAlert({
        kind: 'job_backlog',
        message: `Job backlog is ${totalBacklog} (threshold ${backlogThreshold})`,
        details: { totalBacklog, threshold: backlogThreshold, queues: backlog },
      })
    }
    const refundQueue = backlog.find(queue => queue.name === QUEUE_NAMES.refundRetry)
    if (refundQueue && refundQueue.failed > 0) {
      alerts.push('failed_refund')
      await sendAlert({
        kind: 'failed_refund',
        message: `${refundQueue.failed} refund job(s) are in the failed state`,
        details: { failedJobs: refundQueue.failed },
      })
    }

    return NextResponse.json({
      ok: true,
      connections,
      maxConnections,
      backlog: totalBacklog,
      alerts,
    })
  } catch (error) {
    console.error('Alerts cron error:', error)
    return NextResponse.json({ error: 'Alert sweep failed' }, { status: 500 })
  }
}

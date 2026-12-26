export type AlertKind =
  | 'error_rate'
  | 'p95_latency'
  | 'db_connections'
  | 'job_backlog'
  | 'failed_refund'
  | 'job_failure'

export type AlertPayload = {
  kind: AlertKind
  message: string
  details?: Record<string, unknown>
}

/**
 * Emit an operational alert. Always logs one structured line; additionally
 * POSTs to ALERT_WEBHOOK_URL when configured (Slack-compatible incoming
 * webhook or any JSON collector). Never throws into request/job code.
 */
export async function sendAlert(alert: AlertPayload): Promise<void> {
  const payload = {
    ...alert,
    at: new Date().toISOString(),
  }
  console.error('[ALERT]', JSON.stringify(payload))
  const url = process.env.ALERT_WEBHOOK_URL
  if (!url) return
  try {
    // `text` makes the same payload readable by Slack incoming webhooks;
    // other collectors still receive the structured fields.
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: `[PROD4ME ${alert.kind}] ${alert.message}`,
        ...payload,
      }),
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) {
      console.error(`Alert webhook failed: HTTP ${response.status}`)
    }
  } catch (error) {
    console.error('Alert webhook failed:', error)
  }
}

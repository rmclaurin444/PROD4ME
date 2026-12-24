import type { Session } from 'next-auth'

type SessionUpdateResult = Session | null | undefined
export type UpdateSession = (data?: Record<string, never>) => Promise<SessionUpdateResult>

/**
 * Refresh the Auth.js session until the JWT actually reports a verified email.
 *
 * SessionProvider.update() returns immediately (without sending a request or
 * updating the cookie) while its initial session load is still in flight. A
 * single update() call can therefore race and silently leave the JWT stale.
 * Retrying through a getter picks up the newer update function after the
 * provider re-renders. Each call is also bounded so a stalled session request
 * cannot leave the verification screen spinning forever.
 */
export async function refreshVerifiedSession(
  getUpdate: () => UpdateSession | null | undefined,
  options: {
    attempts?: number
    delayMs?: number
    attemptTimeoutMs?: number
    deadlineMs?: number
    sleep?: (ms: number) => Promise<void>
  } = {},
): Promise<boolean> {
  const attempts = options.attempts ?? 16
  const delayMs = options.delayMs ?? 300
  const attemptTimeoutMs = options.attemptTimeoutMs ?? 3000
  const deadlineMs = options.deadlineMs ?? 10000
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)))
  const deadline = Date.now() + deadlineMs

  for (let attempt = 0; attempt < attempts; attempt++) {
    const update = getUpdate()
    if (update) {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const timeout = new Promise<null>(resolve => {
          timer = setTimeout(() => resolve(null), attemptTimeoutMs)
        })
        const session = await Promise.race([update({}), timeout])
        if (session?.user?.emailVerified) return true
      } catch {
        // A transient session refresh failure: retry until attempts/deadline run out.
      } finally {
        if (timer) clearTimeout(timer)
      }
    }
    if (attempt >= attempts - 1 || Date.now() >= deadline) break
    await sleep(delayMs)
  }
  return false
}

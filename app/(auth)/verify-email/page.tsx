'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { CheckCircle2, Loader2, RefreshCw } from 'lucide-react'
import { refreshVerifiedSession } from '@/lib/session-refresh'

type VerifyState = 'working' | 'verified' | 'notLoggedIn' | 'needsLogin' | 'error'

/**
 * Opened from the email link (signup verification or email change). Confirms
 * the token, then:
 *  - logged in as that user → refresh the session cookie until the JWT has
 *    the verified email, then hard-navigate to the app
 *  - not logged in (opened on a phone, another browser, etc.) → explain and
 *    offer Log in; the waiting tab is notified through BroadcastChannel
 */
export default function VerifyEmailPage() {
  const { update: updateSession } = useSession()
  const updateRef = useRef(updateSession)
  useEffect(() => {
    updateRef.current = updateSession
  }, [updateSession])

  const [state, setState] = useState<VerifyState>('working')
  const [error, setError] = useState('')
  const [email, setEmail] = useState<string | null>(null)
  const fired = useRef(false)

  useEffect(() => {
    if (fired.current) return
    fired.current = true

    void (async () => {
      try {
        const params = new URLSearchParams(window.location.search)
        const token = params.get('token') ?? ''
        const isEmailChange = params.get('change') === '1'
        if (!token) throw new Error('This verification link is missing its token.')

        const sessionRes = await fetch('/api/auth/session', { cache: 'no-store' }).catch(() => null)
        const session = sessionRes?.ok ? await sessionRes.json().catch(() => null) : null
        const sessionEmail: string | null =
          typeof session?.user?.email === 'string' ? session.user.email : null
        const sessionUserId: string | null =
          typeof session?.user?.id === 'string' ? session.user.id : null

        const res = await fetch(
          isEmailChange ? '/api/account/confirm-email-change' : '/api/auth/verify-email',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
            cache: 'no-store',
          },
        )
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setError(typeof data.error === 'string' ? data.error : 'Verification failed')
          setState('error')
          return
        }

        const verifiedEmail = typeof data.email === 'string' ? data.email : null
        const verifiedUserId = typeof data.userId === 'string' ? data.userId : null
        setEmail(verifiedEmail)

        // Compare user ids when both sides provide one: for an email-change
        // link the session still carries the OLD email until it is refreshed.
        const sameAccount =
          sessionUserId && verifiedUserId
            ? sessionUserId === verifiedUserId
            : Boolean(
                sessionEmail &&
                  verifiedEmail &&
                  sessionEmail.toLowerCase() === verifiedEmail.toLowerCase(),
              )

        if (sameAccount) {
          // Retry session updates: SessionProvider.update() silently no-ops
          // if its own initial session fetch is still loading, and a stalled
          // session request must not leave this page as a permanent spinner.
          const refreshed = await refreshVerifiedSession(() => updateRef.current)
          if (refreshed) {
            try {
              const channel = new BroadcastChannel('prod4me-auth')
              channel.postMessage('verified')
              channel.close()
            } catch {
              // BroadcastChannel unavailable: the waiting tab still polls.
            }
            setState('verified')
            window.location.replace('/')
            return
          }
          setState('needsLogin')
          return
        }

        // Verified on a device/browser that is not logged in as this account.
        setState('notLoggedIn')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Verification failed. Please try again.')
        setState('error')
      }
    })()
  }, [])

  if (state === 'working') {
    return (
      <div className="rounded-3xl border border-border bg-surface p-6 text-center">
        <Loader2 size={28} className="mx-auto animate-spin text-brand" />
        <h1 className="mt-4 text-2xl font-black">Verifying your email…</h1>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="rounded-3xl border border-border bg-surface p-6 text-center">
        <RefreshCw size={28} className="mx-auto text-error" />
        <h1 className="mt-4 text-2xl font-black">Email verification failed</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error}</p>
        <Link
          href="/verify-pending"
          className="mt-6 inline-block rounded-xl bg-brand px-5 py-3 text-sm font-black text-brand-foreground"
        >
          Send a new link
        </Link>
      </div>
    )
  }

  if (state === 'verified') {
    return (
      <div className="rounded-3xl border border-border bg-surface p-6 text-center">
        <CheckCircle2 size={28} className="mx-auto text-success" />
        <h1 className="mt-4 text-2xl font-black">Email verified</h1>
        <p className="mt-2 text-sm text-muted-foreground">Taking you to PROD4ME…</p>
      </div>
    )
  }

  if (state === 'needsLogin') {
    return (
      <div className="rounded-3xl border border-border bg-surface p-6 text-center">
        <CheckCircle2 size={28} className="mx-auto text-success" />
        <h1 className="mt-4 text-2xl font-black">Email verified</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your email {email ? `(${email}) ` : ''}is verified, but we couldn&apos;t refresh this
          browser&apos;s session. Log in again to continue.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-block rounded-xl bg-brand px-5 py-3 text-sm font-black text-brand-foreground"
        >
          Log in
        </Link>
      </div>
    )
  }

  return (
    <div className="rounded-3xl border border-border bg-surface p-6 text-center">
      <CheckCircle2 size={28} className="mx-auto text-success" />
      <h1 className="mt-4 text-2xl font-black">Email verified</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Go back to PROD4ME to continue{email ? ` (${email})` : ''}. The tab that was waiting will open the
        app on its own.
      </p>
      <Link
        href="/login"
        className="mt-6 inline-block rounded-xl bg-brand px-5 py-3 text-sm font-black text-brand-foreground"
      >
        Log in
      </Link>
    </div>
  )
}

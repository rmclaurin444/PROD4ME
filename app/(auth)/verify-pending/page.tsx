'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { signOut, useSession } from 'next-auth/react'
import { Loader2, MailWarning, RefreshCw, X } from 'lucide-react'
import { EmailCheckHint, useEmailCheck } from '@/components/app/email-check-hint'
import { refreshVerifiedSession } from '@/lib/session-refresh'

/**
 * Shown to logged-in users whose email is not verified yet. Polls the
 * verification status every 5s (and on tab focus); when verified, refreshes
 * the session JWT and moves to the feed. A BroadcastChannel lets another tab
 * (the one that opened the emailed link) trigger the redirect immediately.
 */
export default function VerifyPendingPage() {
  const [email, setEmail] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  // Dev only: /api/auth/resend-verification returns the link when the address
  // can't actually be delivered to (see the route's comment).
  const [devLink, setDevLink] = useState('')
  const [wrongEmail, setWrongEmail] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const emailCheck = useEmailCheck()

  const { update: updateSession, status } = useSession()
  const updateRef = useRef(updateSession)
  useEffect(() => {
    updateRef.current = updateSession
  }, [updateSession])
  const refreshingRef = useRef(false)
  const verifiedRef = useRef(false)

  useEffect(() => {
    const session = fetch('/api/auth/session', { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        setEmail(data.user?.email ?? null)
      })
      .catch(() => {})
    void session
  }, [])

  // After signup the route transition can preserve the previous page's scroll
  // offset, landing on iPhone-sized screens halfway down this screen. Start
  // at the waiting status so users see it is working immediately.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const refresh = useCallback(async () => {
    if (refreshingRef.current || verifiedRef.current) return
    refreshingRef.current = true
    try {
      const res = await fetch('/api/auth/verification-status', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json().catch(() => null)
      if (!data?.verified) return

      setError('')
      setVerifying(true)
      const refreshed = await refreshVerifiedSession(() => updateRef.current)
      if (!refreshed) {
        setError(
          'Your email is verified, but we could not refresh your session. Please log in again.',
        )
        return
      }

      verifiedRef.current = true
      try {
        const channel = new BroadcastChannel('prod4me-auth')
        channel.postMessage('verified')
        channel.close()
      } catch {
        // BroadcastChannel unavailable: other tabs still poll.
      }
      window.location.replace('/')
    } catch {
      // Transient polling/network error: keep the interval alive for the next tick.
    } finally {
      refreshingRef.current = false
      if (!verifiedRef.current) setVerifying(false)
    }
  }, [])

  useEffect(() => {
    if (status !== 'authenticated') return
    void refresh()
    const interval = setInterval(() => void refresh(), 5000)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    const channel = new BroadcastChannel('prod4me-auth')
    channel.onmessage = () => void refresh()
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      channel.close()
    }
  }, [refresh, status])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => setCooldown(c => c - 1), 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  const resend = async () => {
    if (cooldown > 0) return
    setResending(true)
    setError('')
    setInfo('')
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not resend')
      if (data.verified) {
        await refresh()
        return
      }
      setCooldown(60)
      setDevLink(data.devLink ?? '')
      setInfo(
        data.devLink
          ? data.emailSent
            ? 'Email sent — link also shown below for development.'
            : 'Link created — no email sent in development.'
          : 'Email sent — check your inbox.'
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend')
    } finally {
      setResending(false)
    }
  }

  const changeEmail = async () => {
    setError('')
    setInfo('')
    try {
      const res = await fetch('/api/account/change-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newEmail, currentPassword: password }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.field === 'email') emailCheck.setFromServer(data.error, data.suggestion)
        throw new Error(data.error ?? 'Could not change email')
      }
      setWrongEmail(false)
      emailCheck.clear()
      setPassword('')
      setEmail(newEmail)
      setInfo('A new link was sent to your new address.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change email')
    }
  }

  if (status === 'loading') {
    return (
      <div className="rounded-3xl border border-border bg-surface p-6">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin" /> Checking your session…
        </p>
      </div>
    )
  }
  if (status === 'unauthenticated') {
    return (
      <div className="rounded-3xl border border-border bg-surface p-6">
        <div className="grid size-12 place-items-center rounded-2xl bg-brand/10 text-brand">
          <MailWarning size={22} />
        </div>
        <h1 className="mt-4 text-2xl font-black">Sign in to verify your email</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You are signed out. Log in to continue email verification.
        </p>
        <Link
          href="/login"
          className="mt-5 flex w-full items-center justify-center rounded-xl bg-brand px-4 py-3 text-sm font-black text-brand-foreground"
        >
          Log in
        </Link>
        <Link
          href="/support?topic=Account%20and%20login"
          className="mt-3 flex w-full items-center justify-center rounded-xl border border-border bg-surface px-4 py-3 text-sm font-black text-foreground hover:bg-surface-2"
        >
          Contact support
        </Link>
      </div>
    )
  }
  return (
    <div className="rounded-3xl border border-border bg-surface p-6">
      <div className="flex items-center justify-between">
        <div className="grid size-12 place-items-center rounded-2xl bg-brand/10 text-brand">
          <MailWarning size={22} />
        </div>
        <button onClick={() => void signOut({ callbackUrl: '/login' })} className="inline-flex min-h-6 items-center px-1 text-xs font-bold text-muted-foreground hover:text-foreground">
          Sign out
        </button>
      </div>

      <h1 className="mt-4 text-2xl font-black">Verify your email</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        We sent a link to <b className="text-foreground">{email ?? 'your email'}</b>. Verify your
        email to purchase beats and use the Studio. You can keep browsing without verifying.
      </p>

      <div className="mt-6 flex items-center gap-2 rounded-2xl border border-border bg-surface-2/50 p-4">
        {verifying ? (
          <>
            <Loader2 size={16} className="animate-spin text-success" />
            <p className="text-xs font-semibold text-muted-foreground" aria-live="polite">
              Email verified — signing you in…
            </p>
          </>
        ) : (
          <>
            <Loader2 size={16} className="animate-spin text-brand" />
            <p className="text-xs font-semibold text-muted-foreground">
              Waiting for verification — this page opens the app automatically.
            </p>
          </>
        )}
      </div>

      {/* Prompt: unverified accounts can browse freely — verification only
          unlocks purchasing and the Studio, so this page is never a trap */}
      <Link
        href="/"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-black text-foreground hover:bg-surface-2"
      >
        Continue browsing without verifying
      </Link>

      {error && <p className="mt-4 rounded-xl border border-error/30 bg-error/10 p-3 text-xs font-bold text-error">{error}</p>}
      {info && <p className="mt-4 rounded-xl border border-success/30 bg-success/10 p-3 text-xs font-bold text-success">{info}</p>}
      {devLink && (
        <div className="mt-4 rounded-2xl border border-brand/20 bg-brand/[.06] p-4">
          <p className="text-xs font-black uppercase tracking-widest text-brand">Dev verification link</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Development only — open this to verify without receiving the email:
          </p>
          <Link href={devLink} className="mt-2 block break-all text-xs font-bold text-brand">
            {devLink}
          </Link>
        </div>
      )}

      <Link
        href={`/support?topic=${encodeURIComponent('Account and login')}${email ? `&email=${encodeURIComponent(email)}` : ''}`}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-black text-foreground hover:bg-surface-2"
      >
        Still can’t verify? Contact support
      </Link>
      <button
        onClick={() => void resend()}
        disabled={resending || cooldown > 0}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 text-sm font-black text-brand-foreground disabled:opacity-50"
      >
        {resending ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
        {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend email'}
      </button>

      {!wrongEmail ? (
        <button
          onClick={() => setWrongEmail(true)}
          className="mt-3 inline-flex min-h-6 w-full items-center justify-center py-1 text-center text-xs font-bold text-muted-foreground hover:text-foreground"
        >
          Wrong email?
        </button>
      ) : (
        <div className="mt-4 rounded-2xl border border-border bg-surface-2/50 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-muted-foreground">Change email</p>
            <button onClick={() => setWrongEmail(false)} aria-label="Cancel email change" className="grid size-6 place-items-center rounded-full hover:bg-surface-2">
              <X size={14} />
            </button>
          </div>
          <input
            type="email"
            value={newEmail}
            onChange={e => {
              setNewEmail(e.target.value)
              emailCheck.clear()
            }}
            onBlur={() => void emailCheck.check(newEmail)}
            className="input mt-2"
            placeholder="New email"
            aria-label="New email"
          />
          <EmailCheckHint
            hint={emailCheck.hint}
            className="mt-1.5"
            onUseSuggestion={suggestion => {
              setNewEmail(suggestion)
              emailCheck.clear()
            }}
          />
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="input mt-2"
            placeholder="Current password"
            aria-label="Current password"
          />
          <button
            onClick={() => void changeEmail()}
            disabled={!newEmail.includes('@') || !password || emailCheck.hint?.ok === false}
            className="mt-3 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
          >
            Update email and resend link
          </button>
        </div>
      )}
    </div>
  )
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Check, KeyRound, Link2, Loader2, Mail, Phone, UserRound, X } from 'lucide-react'
import { ThemeToggle } from '@/components/app/theme-toggle'
import { signOut } from 'next-auth/react'
import { EmailCheckHint, useEmailCheck } from '@/components/app/email-check-hint'
import { EmailNotificationsSection, ReceiptsSection } from '@/components/app/settings-email'
import { PayoutsCard } from '@/components/app/payouts'
import { GenresSection } from '@/components/app/settings-genres'

type Account = {
  role: string
  emailOffers: boolean
  emailSales: boolean
  username: string
  email: string
  pendingEmail: string | null
  emailVerified: boolean
  phone: string | null
  phoneVerified: boolean
  hasPassword: boolean
  passwordChangedAt: string | null
  phoneEnabled: boolean
  identities: { provider: string; createdAt: string }[]
  genres: string[]
  googleSsoEnabled: boolean
}

function fmtDate(iso: string | null): string {
  if (!iso) return 'Never changed'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso)
  )
}

/** Account Settings — opened from the header gear icon. */
export function SettingsView({
  onClose,
  focusSection,
  isAdmin = false,
}: {
  onClose: () => void
  /** section id to scroll to once loaded (email deep link: email-notifications) */
  focusSection?: string | null
  /** Admin-only: expose the Dev panel link that used to sit in mobile nav. */
  isAdmin?: boolean
}) {
  const [account, setAccount] = useState<Account | null>(null)
  const router = useRouter()
  const emailCheck = useEmailCheck()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState('')
  const [focusGoogleConnect, setFocusGoogleConnect] = useState(false)
  const googleConnectRef = useRef<HTMLButtonElement>(null)

  // username
  const [username, setUsername] = useState('')

  // change email
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')

  // change password
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // set first password (passwordless Google accounts)
  const [firstPassword, setFirstPassword] = useState('')
  const [firstConfirmPassword, setFirstConfirmPassword] = useState('')

  // phone
  const [phone, setPhone] = useState('')
  const [phonePassword, setPhonePassword] = useState('')
  const [phoneCode, setPhoneCode] = useState('')
  const [phoneStage, setPhoneStage] = useState<'idle' | 'code'>('idle')
  const [devCode, setDevCode] = useState<string | null>(null)
  const [phoneRemovePassword, setPhoneRemovePassword] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/account')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed to load account')
      setAccount(data)
      setUsername(data.username)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load account')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!focusGoogleConnect || !account) return
    if (!account.identities.some(identity => identity.provider === 'google')) {
      googleConnectRef.current?.focus()
      setFocusGoogleConnect(false)
    }
  }, [focusGoogleConnect, account])

  // Google link callback lands on /?open=settings&section=connected-accounts&google=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const result = params.get('google')
    if (!result) return
    const infos: Record<string, string> = {
      linked: 'Google account connected.',
      unlinked: 'Google account disconnected.',
    }
    const errors: Record<string, string> = {
      already_linked: 'That Google account is already linked to another PROD4ME account.',
      unverified: 'Google did not verify that email address, so it could not be connected.',
      cancelled: 'Google connection was cancelled.',
      expired: 'Google connection expired. Please try again.',
      error: 'Could not connect Google. Please try again.',
      not_configured: 'Google sign-in is not configured.',
    }
    if (infos[result]) setInfo(infos[result])
    else setError(errors[result] ?? 'Could not connect Google. Please try again.')
    params.delete('google')
    const rest = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`)
  }, [])

  // ─── Email verification from settings (for users who skipped signup) ──────
  // Resend the verification email, then poll the status for up to 2 minutes:
  // clicking the link in the email flips the chip live without reopening.
  const [verifyWaiting, setVerifyWaiting] = useState(false)
  const [resentTo, setResentTo] = useState<string | null>(null)
  const resendVerification = async () => {
    setBusy('resend-verification')
    setError('')
    setInfo('')
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not send the verification email')
      if (data.verified) {
        await load()
        setInfo('Your email is already verified.')
        return
      }
      setResentTo(account?.email ?? null)
      setVerifyWaiting(true)
      setInfo(`Verification email sent to ${account?.email}. Click the link in it to verify.`)
      const started = Date.now()
      const poll = window.setInterval(async () => {
        if (Date.now() - started > 120_000) {
          window.clearInterval(poll)
          setVerifyWaiting(false)
          return
        }
        const status = await fetch('/api/auth/verification-status')
        const statusData = await status.json()
        if (statusData.verified) {
          window.clearInterval(poll)
          setVerifyWaiting(false)
          setResentTo(null)
          setInfo('Email verified!')
          await load()
        }
      }, 5000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the verification email')
    } finally {
      setBusy('')
    }
  }

  // deep link from an email footer: scroll once the sections have rendered
  const accountLoaded = account !== null
  useEffect(() => {
    if (!accountLoaded || !focusSection) return
    document.getElementById(focusSection)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [accountLoaded, focusSection])

  const call = async (path: string, method: string, body: unknown, successMessage?: string) => {
    setBusy(path)
    setError('')
    setInfo('')
    try {
      const res = await fetch(`/api/account${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Request failed')
      await load()
      if (successMessage) setInfo(successMessage)
      return data
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
      return null
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-5 pb-28 pt-24 md:px-12">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-widest text-brand">Account</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        >
          <X size={20} />
        </button>
      </div>
      <h1 className="mt-2 text-4xl font-black">Settings</h1>

      {/* Compact shortcuts so mobile keeps Studio / Dev reachable after the
          bottom nav shrank to the five primary destinations. */}
      <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
        <Link
          href="/studio"
          className="inline-flex min-h-9 items-center rounded-full border border-border bg-surface px-3 py-2 hover:bg-surface-2"
        >
          Open Studio
        </Link>
        {isAdmin && (
          <Link
            href="/dev"
            className="inline-flex min-h-9 items-center rounded-full border border-border bg-surface px-3 py-2 hover:bg-surface-2"
          >
            Dev panel
          </Link>
        )}
      </div>

      {(() => {
        // the account fetch resolves in an effect below — never dereference
        // the null initial state (loading spinner, then a retry on failure)
        if (!account) {
          if (loading) {
            return (
              <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="animate-spin" size={16} /> Loading settings…
              </p>
            )
          }
          return (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-error">{error || 'Failed to load account'}</p>
              <button
                onClick={() => void load()}
                className="mt-3 rounded-xl bg-surface-2 px-4 py-2 text-xs font-black"
              >
                Try again
              </button>
            </div>
          )
        }
        const acct: Account = account
        const googleIdentity = acct.identities.find(identity => identity.provider === 'google')
        const canDisconnectGoogle =
          acct.hasPassword || acct.identities.some(identity => identity.provider !== 'google')
        return (
      <div>
      {error && <p className="mt-4 rounded-xl border border-error/30 bg-error/10 p-3 text-xs font-bold text-error">{error}</p>}
      {info && <p className="mt-4 rounded-xl border border-success/30 bg-success/10 p-3 text-xs font-bold text-success">{info}</p>}

      {/* ---- account ---- */}
      <section className="mt-8 rounded-3xl border border-border bg-surface p-6">
        <div className="flex items-center gap-2">
          <UserRound size={16} className="text-brand" />
          <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Account</h2>
        </div>

        <label className="mt-4 block text-xs font-bold text-muted-foreground">
          Username
          <div className="mt-2 flex gap-2">
            <input
              value={username}
              onChange={e => setUsername(e.target.value.toLowerCase())}
              className="input"
              aria-label="Username"
            />
            <button
              type="button"
              onClick={() =>
                void call('/username', 'PATCH', { username }, 'Username saved.').then(data => {
                  if (data) router.refresh()
                })
              }
              disabled={busy !== '' || username === acct.username}
              aria-label="Save username"
              title="Save username"
              className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
            >
              {busy === '/username' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            </button>
          </div>
        </label>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Mail size={14} className="shrink-0 text-muted-foreground" />
            <span className="truncate text-sm font-semibold">{acct.email}</span>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${
              acct.emailVerified ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning'
            }`}
          >
            {acct.emailVerified ? 'Verified' : 'Unverified'}
          </span>
        </div>

        {/* verify your email from settings — for users who skipped signup verification */}
        {!acct.emailVerified && (
          <div className="mt-4 rounded-2xl border border-warning/30 bg-warning/10 p-4">
            <p className="text-xs font-bold text-warning">
              Your email isn&apos;t verified yet. Studio access and purchases stay locked until it is.
            </p>
            {resentTo && (
              <p className="mt-2 text-xs font-semibold text-muted-foreground">
                {verifyWaiting
                  ? `Sent to ${resentTo} — click the link in the email. Waiting for verification…`
                  : `Sent to ${resentTo}.`}
              </p>
            )}
            <button
              onClick={() => void resendVerification()}
              disabled={busy !== '' || verifyWaiting}
              className="mt-3 rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
            >
              {busy === 'resend-verification' ? (
                <Loader2 size={14} className="inline animate-spin" />
              ) : resentTo ? (
                'Send again'
              ) : (
                'Resend verification email'
              )}
            </button>
          </div>
        )}
        {acct.pendingEmail && (
          <p className="mt-1 text-xs font-semibold text-warning">Pending: {acct.pendingEmail}</p>
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Phone size={14} className="shrink-0 text-muted-foreground" />
            <span className="truncate text-sm font-semibold">
              {acct.phone ?? 'No phone added'}
            </span>
          </div>
          {acct.phone && (
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${
                acct.phoneVerified ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning'
              }`}
            >
              {acct.phoneVerified ? 'Verified' : 'Unverified'}
            </span>
          )}
        </div>
      </section>

      {/* ---- connected accounts (Google) ---- */}
      {(acct.googleSsoEnabled || googleIdentity) && (
        <section id="connected-accounts" className="mt-6 rounded-3xl border border-border bg-surface p-6">
          <div className="flex items-center gap-2">
            <Link2 size={16} className="text-brand" />
            <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">
              Connected accounts
            </h2>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-2/40 p-4">
            <div className="min-w-0">
              <p className="text-sm font-black">Google</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {googleIdentity
                  ? `Connected ${fmtDate(googleIdentity.createdAt)}`
                  : 'Not connected — use Google to sign in to PROD4ME.'}
              </p>
            </div>
            {googleIdentity ? (
              <button
                type="button"
                onClick={() =>
                  void call('/identities/google', 'DELETE', undefined, 'Google account disconnected.').then(
                    data => {
                      if (data) setFocusGoogleConnect(true)
                    },
                  )
                }
                disabled={busy !== '' || !canDisconnectGoogle}
                title={!canDisconnectGoogle ? 'Set a password before disconnecting Google' : undefined}
                className="min-h-9 shrink-0 rounded-xl border border-error/40 px-4 py-2 text-xs font-black text-error hover:bg-error/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy === '/identities/google' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  'Disconnect'
                )}
              </button>
            ) : acct.googleSsoEnabled ? (
              <button
                ref={googleConnectRef}
                type="button"
                onClick={() => {
                  window.location.assign('/api/account/link/google/start')
                }}
                className="min-h-9 shrink-0 rounded-xl bg-brand px-4 py-2 text-xs font-black text-brand-foreground"
              >
                Connect
              </button>
            ) : null}
          </div>
          {googleIdentity && !canDisconnectGoogle && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Set a password below before disconnecting Google — it&apos;s your only sign-in method.
            </p>
          )}
        </section>
      )}

      {/* ---- payouts (producers only): Stripe Connect setup from settings ---- */}
      {acct.role === 'PRODUCER' && <PayoutsCard />}

      {/* ---- change email ---- */}
      <section className="mt-6 rounded-3xl border border-border bg-surface p-6">
        <div className="flex items-center gap-2">
          <Mail size={16} className="text-brand" />
          <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Change email</h2>
        </div>
        {!acct.hasPassword ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Set a password in the Password section before changing your email.
          </p>
        ) : (
          <>
            {acct.pendingEmail && (
              <p className="mt-2 text-xs font-semibold text-warning">Pending: {acct.pendingEmail}</p>
            )}
            <input
              type="email"
              value={newEmail}
              onChange={e => {
                setNewEmail(e.target.value)
                emailCheck.clear()
              }}
              onBlur={() => void emailCheck.check(newEmail)}
              className="input mt-3"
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
              value={emailPassword}
              onChange={e => setEmailPassword(e.target.value)}
              className="input mt-2"
              placeholder="Current password"
              aria-label="Current password for email change"
            />
            <button
              onClick={() => void call('/change-email', 'POST', { newEmail, currentPassword: emailPassword }, 'Confirmation link sent.').then(() => setEmailPassword(''))}
              disabled={busy !== '' || !newEmail.includes('@') || !emailPassword || emailCheck.hint?.ok === false}
              className="mt-3 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
            >
              {busy === '/change-email' ? <Loader2 size={14} className="mx-auto animate-spin" /> : 'Send confirmation to new email'}
            </button>
            <p className="mt-2 text-[11px] text-muted-foreground">
              The email switches only after the link in the new inbox is clicked.
            </p>
          </>
        )}
      </section>

      {/* ---- password ---- */}
      <section id="password" className="mt-6 rounded-3xl border border-border bg-surface p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-brand" />
            <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Password</h2>
          </div>
          <span className="text-xs text-muted-foreground">
            {acct.hasPassword ? `•••••••• · Last changed ${fmtDate(acct.passwordChangedAt)}` : 'Not set'}
          </span>
        </div>

        {!acct.hasPassword ? (
          <>
            <p className="mt-3 text-xs text-muted-foreground">
              You sign in with Google. Set a password to also sign in with email, username, or phone
              and to change your email or phone number.
            </p>
            <input
              type="password"
              value={firstPassword}
              onChange={e => setFirstPassword(e.target.value)}
              className="input mt-3"
              placeholder="New password (8+ characters)"
              aria-label="New password"
            />
            <input
              type="password"
              value={firstConfirmPassword}
              onChange={e => setFirstConfirmPassword(e.target.value)}
              className="input mt-2"
              placeholder="Confirm new password"
              aria-label="Confirm new password"
            />
            {firstPassword && firstConfirmPassword && firstPassword !== firstConfirmPassword && (
              <p className="mt-2 text-xs font-semibold text-error">Passwords do not match</p>
            )}
            <button
              onClick={() =>
                void call(
                  '/set-password',
                  'POST',
                  { newPassword: firstPassword },
                  'Password set. You can now log in with it and change your email or phone.',
                ).then(data => {
                  if (data) {
                    setFirstPassword('')
                    setFirstConfirmPassword('')
                  }
                })
              }
              disabled={busy !== '' || firstPassword.length < 8 || firstPassword !== firstConfirmPassword}
              className="mt-3 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
            >
              {busy === '/set-password' ? <Loader2 size={14} className="mx-auto animate-spin" /> : 'Set password'}
            </button>
          </>
        ) : (
          <>
            <input
              type="password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              className="input mt-3"
              placeholder="Current password"
              aria-label="Current password"
            />
            <input
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              className="input mt-2"
              placeholder="New password (8+ characters)"
              aria-label="New password"
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              className="input mt-2"
              placeholder="Confirm new password"
              aria-label="Confirm new password"
            />
            {newPassword && confirmPassword && newPassword !== confirmPassword && (
              <p className="mt-2 text-xs font-semibold text-error">Passwords do not match</p>
            )}
            <button
              onClick={() =>
                void call('/change-password', 'POST', { currentPassword, newPassword }, 'Password changed.').then(() => {
                  setCurrentPassword('')
                  setNewPassword('')
                  setConfirmPassword('')
                })
              }
              disabled={busy !== '' || !currentPassword || newPassword.length < 8 || newPassword !== confirmPassword}
              className="mt-3 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
            >
              {busy === '/change-password' ? <Loader2 size={14} className="mx-auto animate-spin" /> : 'Change password'}
            </button>
          </>
        )}
      </section>

      {/* ---- phone ---- */}
      {acct.phoneEnabled && (
        <section className="mt-6 rounded-3xl border border-border bg-surface p-6">
          <div className="flex items-center gap-2">
            <Phone size={16} className="text-brand" />
            <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Phone</h2>
          </div>

          {!acct.hasPassword ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Set a password in the Password section before changing your phone number.
            </p>
          ) : phoneStage === 'code' ? (
            <>
              <input
                value={phoneCode}
                onChange={e => setPhoneCode(e.target.value.replace(/\D/g, ''))}
                className="input mt-3"
                placeholder="6-digit code"
                aria-label="Phone verification code"
                inputMode="numeric"
                maxLength={6}
              />
              {devCode && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Dev mode — verification code: <b>{devCode}</b>
                </p>
              )}
              <button
                onClick={() =>
                  void call('/phone/verify', 'POST', { code: phoneCode }, 'Phone verified.').then(() =>
                    setPhoneStage('idle')
                  )
                }
                disabled={busy !== '' || phoneCode.length !== 6}
                className="mt-3 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
              >
                {busy === '/phone/verify' ? <Loader2 size={14} className="mx-auto animate-spin" /> : 'Verify phone'}
              </button>
            </>
          ) : (
            <>
              <input
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="input mt-3"
                placeholder={acct.phone ?? '+14045551234'}
                aria-label="Phone number"
              />
              <input
                type="password"
                value={phonePassword}
                onChange={e => setPhonePassword(e.target.value)}
                className="input mt-2"
                placeholder="Current password"
                aria-label="Current password for phone change"
              />
              <button
                onClick={() =>
                  void call('/phone', 'POST', { phone, currentPassword: phonePassword }, 'Code sent.').then(data => {
                    if (data?.devCode) setDevCode(data.devCode)
                    setPhoneStage('code')
                    setPhonePassword('')
                  })
                }
                disabled={busy !== '' || !phone || !phonePassword}
                className="mt-3 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
              >
                {acct.phone ? 'Change phone number' : 'Add phone number'}
              </button>
            </>
          )}
          {acct.hasPassword && acct.phone && (
            <div className="mt-3 flex items-center gap-2">
              <input
                type="password"
                value={phoneRemovePassword}
                onChange={e => setPhoneRemovePassword(e.target.value)}
                className="input"
                placeholder="Current password to remove phone"
                aria-label="Current password to remove phone"
              />
              <button
                onClick={() =>
                  void call('/phone', 'DELETE', { currentPassword: phoneRemovePassword }, 'Phone removed.').then(() =>
                    setPhoneRemovePassword('')
                  )
                }
                disabled={busy !== '' || !phoneRemovePassword}
                className="shrink-0 rounded-xl border border-error/40 px-3 py-2.5 text-xs font-black text-error hover:bg-error/10 disabled:opacity-40"
              >
                Remove
              </button>
            </div>
          )}
        </section>
      )}

      {/* ---- artist genres ---- */}
      {acct.role === 'ARTIST' && (
        <GenresSection
          genres={acct.genres}
          onSaved={genres => setAccount(current => (current ? { ...current, genres } : current))}
        />
      )}

      {/* ---- email notifications + receipts / sales (Prompt 15) ---- */}
      <EmailNotificationsSection
        role={acct.role}
        emailOffers={acct.emailOffers}
        emailSales={acct.emailSales}
        onSaved={prefs => setAccount(current => (current ? { ...current, ...prefs } : current))}
      />
      <ReceiptsSection />

      {/* ---- appearance ---- */}
      <section className="mt-6 rounded-3xl border border-border bg-surface p-6">
        <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Appearance</h2>
        <div className="mt-3">
          <ThemeToggle />
        </div>
      </section>

      {/* ---- legal ---- */}
      <section className="mt-6 rounded-3xl border border-border bg-surface p-6">
        <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Legal</h2>
        <div className="mt-3 flex flex-wrap gap-4 text-sm font-bold">
          <Link href="/terms" className="inline-flex min-h-6 items-center text-foreground underline underline-offset-2">
            Terms of Service
          </Link>
          <Link href="/privacy" className="inline-flex min-h-6 items-center text-foreground underline underline-offset-2">
            Privacy Policy
          </Link>
          <Link href="/support" className="inline-flex min-h-6 items-center text-foreground underline underline-offset-2">
            Support
          </Link>
        </div>
      </section>

      <button
        onClick={() => void signOut({ callbackUrl: '/login' })}
        className="mt-8 w-full rounded-2xl border border-border bg-surface px-4 py-3 text-sm font-black hover:bg-surface-2"
      >
        Sign out
      </button>
      </div>
        );
      })()}
    </div>
  )
}


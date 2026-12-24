'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { signIn } from 'next-auth/react'
import { safeCallbackPath } from '@/lib/redirect'
import { GoogleSignInButton, OrDivider } from '@/components/auth/google-sign-in-button'

const GOOGLE_ERRORS: Record<string, string> = {
  GoogleEmailUnverified:
    'Google could not verify that email address. Use password login or try another Google account.',
  OAuthAccountNotLinked:
    'That Google account could not be linked automatically. Log in with your existing method, then connect Google in Settings.',
  AccessDenied: 'Google sign-in was cancelled or denied.',
  Configuration: 'Google sign-in is not configured correctly. Please use password login.',
}

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)

  const focusPasswordAfterError = () => {
    window.setTimeout(() => passwordRef.current?.focus(), 0)
  }

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('error')
    if (!code) return
    setError(GOOGLE_ERRORS[code] ?? 'Sign-in could not be completed. Please try again.')
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result = await signIn('credentials', {
        identifier,
        password,
        redirect: false,
      })

      if (result?.error) {
        setError('Incorrect login or password')
        setLoading(false)
        focusPasswordAfterError()
        return
      }

      // Prompt 15: return to the page that sent the user here (e.g. an email
      // button like /?open=library). Same-origin paths only — never an
      // external redirect.
      const callbackUrl = new URLSearchParams(window.location.search).get('callbackUrl')
      const destination = safeCallbackPath(callbackUrl)
      router.push(destination)
      router.refresh()
    } catch {
      setError('Something went wrong. Please try again.')
      setLoading(false)
      focusPasswordAfterError()
    }
  }

  return (
    <div className="rounded-3xl border border-border bg-surface p-6">
      <h1 className="text-2xl font-black">Welcome back</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Log in with your email, username, or phone.
      </p>

      {googleEnabled && (
        <>
          <div className="mt-6">
            <GoogleSignInButton />
          </div>
          <OrDivider />
        </>
      )}

      <form onSubmit={handleSubmit} className={`${googleEnabled ? '' : 'mt-6 '}flex flex-col gap-4`}>
        <label className="text-xs font-bold text-muted-foreground">
          Email, username, or phone
          <input
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            className="input mt-2"
            placeholder="you@gmail.com · username · +14045551234"
            aria-label="Email, username, or phone"
            required
          />
        </label>

        <label className="text-xs font-bold text-muted-foreground">
          Password
          <input
            ref={passwordRef}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input mt-2"
            placeholder="Your password"
            aria-label="Password"
            required
          />
        </label>

        {error && (
          <p role="alert" className="text-sm font-semibold text-error">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-2 w-full rounded-xl bg-brand px-4 py-3 text-sm font-black text-brand-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading ? 'Logging in...' : 'Log in'}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-muted-foreground">
        <Link href="/forgot" className="inline-flex min-h-6 items-center px-1 font-bold text-brand">
          Forgot password?
        </Link>
      </p>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{' '}
        <Link href="/signup" className="font-bold text-brand">
          Sign up
        </Link>
      </p>
    </div>
  )
}

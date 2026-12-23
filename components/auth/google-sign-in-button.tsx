'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { signIn } from 'next-auth/react'
import { safeCallbackPath } from '@/lib/redirect'

/**
 * Starts Auth.js Google OAuth. Preserves a safe same-origin callbackUrl from
 * the current page, defaulting to the feed.
 */
export function GoogleSignInButton({ callbackUrl }: { callbackUrl?: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleClick = async () => {
    setLoading(true)
    setError('')
    try {
      const fromQuery = new URLSearchParams(window.location.search).get('callbackUrl')
      const destination = safeCallbackPath(callbackUrl ?? fromQuery)
      await signIn('google', { callbackUrl: destination })
    } catch {
      setError('Could not start Google sign-in. Please try again.')
      setLoading(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={loading}
        className="flex min-h-11 w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-black text-foreground transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? (
          <Loader2 size={18} className="animate-spin" />
        ) : (
          <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
            <path
              fill="#FFC107"
              d="M43.611 20.083H42V20H24v8h11.303C33.654 32.657 29.223 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
            />
            <path
              fill="#FF3D00"
              d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
            />
            <path
              fill="#4CAF50"
              d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.953 11.953 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
            />
            <path
              fill="#1976D2"
              d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
            />
          </svg>
        )}
        {loading ? 'Redirecting to Google…' : 'Continue with Google'}
      </button>
      {error && <p className="mt-2 text-xs font-semibold text-error">{error}</p>}
    </div>
  )
}

export function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

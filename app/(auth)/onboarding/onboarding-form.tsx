'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { AudioLines, Check, Loader2, Mic2, Music4 } from 'lucide-react'
import { TagInput } from '@/components/app/tag-input'
import { MAX_GENRES } from '@/lib/genres'
import { phoneError as phoneValidationError } from '@/lib/username'

type Role = 'PRODUCER' | 'ARTIST'

export function OnboardingForm({
  initialName,
  email,
  callbackUrl,
}: {
  initialName: string
  email: string
  callbackUrl: string
}) {
  const router = useRouter()
  const { update: updateSession } = useSession()
  const [name, setName] = useState(initialName)
  const [username, setUsername] = useState('')
  const [usernameError, setUsernameError] = useState('')
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null)
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [role, setRole] = useState<Role | null>(null)
  const [genres, setGenres] = useState<string[]>([])
  const [popularGenres, setPopularGenres] = useState<string[]>([])
  const [error, setError] = useState('')
  const [emailTaken, setEmailTaken] = useState(false)
  const [expired, setExpired] = useState(false)
  const [loading, setLoading] = useState(false)

  // live username availability (same rules/endpoint as password signup)
  useEffect(() => {
    const normalized = username.trim().toLowerCase()
    if (!normalized) {
      setUsernameAvailable(null)
      setUsernameError('')
      return
    }
    if (!/^[a-z0-9_.]{3,20}$/.test(normalized)) {
      setUsernameAvailable(false)
      setUsernameError('3–20 characters: lowercase letters, numbers, "_" and "."')
      return
    }
    setUsernameError('')
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/username-available?u=${encodeURIComponent(normalized)}`)
        if (!res.ok) return
        const data = await res.json()
        setUsernameAvailable(!!data.available)
        if (!data.available) setUsernameError('That username is taken')
      } catch {
        // availability is cosmetic; the server re-checks on submit
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [username])

  useEffect(() => {
    if (role !== 'ARTIST') return
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch('/api/tags?type=genre')
        if (!res.ok) return
        const data = await res.json()
        if (cancelled) return
        setPopularGenres(
          ((data.tags ?? []) as { name: string }[]).map(t => t.name).slice(0, MAX_GENRES),
        )
      } catch {
        // decorative chips only
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [role])

  const toggleGenre = (genre: string) => {
    const adding = !genres.includes(genre)
    setGenres(current =>
      current.includes(genre)
        ? current.filter(g => g !== genre)
        : current.length >= MAX_GENRES
          ? current
          : [...current, genre],
    )
    if (adding) {
      requestAnimationFrame(() => {
        document.querySelector<HTMLInputElement>('input[aria-label="Add a tag"]')?.focus()
      })
    }
  }

  const suggestedGenres = popularGenres.filter(g => !genres.includes(g))

  const handleSubmit = async () => {
    if (expired) return
    if (!name.trim()) return setError('Name is required')
    if (!username.trim()) return setError('Username is required')
    if (usernameAvailable === false) return setError(usernameError || 'That username is taken')
    if (phone.trim()) {
      const pErr = phoneValidationError(phone)
      if (pErr) {
        setPhoneError(pErr)
        return setError(pErr)
      }
    }
    if (!role) return setError('Please select a role to continue')

    setError('')
    setEmailTaken(false)
    setLoading(true)

    try {
      const res = await fetch('/api/auth/sso/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          username: username.trim().toLowerCase(),
          phone: phone.trim() || undefined,
          role,
          genres: role === 'ARTIST' ? genres : [],
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.code === 'PENDING_EXPIRED' || res.status === 401) setExpired(true)
        if (data.existingEmail) setEmailTaken(true)
        if (data.field === 'username') setUsernameError(data.error)
        if (data.field === 'phone') setPhoneError(data.error)
        setError(data.error || 'Could not create your account')
        setLoading(false)
        return
      }

      // The API already rotated the session cookie via unstable_update; sync
      // the client SessionProvider before navigating.
      try {
        await updateSession({})
      } catch {
        // navigation still works because the HTTP cookie is current
      }
      router.replace(callbackUrl)
      router.refresh()
    } catch {
      setError('Something went wrong. Please try again.')
      setLoading(false)
    }
  }

  return (
    <div className="rounded-3xl border border-border bg-surface p-6">
      <h1 className="text-2xl font-black">Finish setting up your account</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Signed in with Google as <b className="text-foreground">{email}</b>.
      </p>

      <div className="mt-6 flex flex-col gap-4">
        <label className="text-xs font-bold text-muted-foreground">
          Email (from Google)
          <input
            type="email"
            value={email}
            readOnly
            className="input mt-2 cursor-not-allowed opacity-70"
            aria-label="Email from Google"
          />
          <span className="mt-1 block text-[11px] font-semibold text-muted-foreground">
            Verified by Google. You can change it later in Settings.
          </span>
        </label>

        <label className="text-xs font-bold text-muted-foreground">
          Name
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="input mt-2"
            placeholder="Your name"
            aria-label="Name"
          />
        </label>

        <div>
          <label className="text-xs font-bold text-muted-foreground">
            Username
            <input
              type="text"
              value={username}
              onChange={e => setUsername(e.target.value.toLowerCase())}
              className="input mt-2"
              placeholder="e.g. beatmaker_j"
              aria-label="Username"
            />
          </label>
          <div className="mt-2 min-h-5 text-xs font-semibold" aria-live="polite">
            {usernameError ? (
              <span className="block text-error">{usernameError}</span>
            ) : usernameAvailable ? (
              <span className="block text-success">Username available ✓</span>
            ) : null}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-muted-foreground">
            Phone (optional)
            <input
              type="tel"
              value={phone}
              onChange={e => {
                const next = e.target.value
                setPhone(next)
                if (!next.trim()) setPhoneError('')
                else if (phoneError) setPhoneError(phoneValidationError(next) ?? '')
              }}
              onBlur={() => setPhoneError(phone.trim() ? (phoneValidationError(phone) ?? '') : '')}
              className="input mt-2"
              placeholder="+14045551234"
              aria-label="Phone"
            />
          </label>
          <div className="mt-2 min-h-5 text-xs font-semibold text-error" aria-live="polite">
            {phoneError}
          </div>
        </div>
      </div>

      <div className="mt-5">
        <p className="text-xs font-bold text-muted-foreground">Role</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          This decides your tools. It can&apos;t be changed after you finish.
        </p>
        <div className="mt-3 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setRole('PRODUCER')}
            className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition ${
              role === 'PRODUCER'
                ? 'border-brand bg-brand/10'
                : 'border-border bg-surface hover:border-border'
            }`}
            aria-pressed={role === 'PRODUCER'}
          >
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground">
              <AudioLines size={20} />
            </div>
            <div className="flex-1">
              <p className="font-black">Producer</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Upload beats, track stats, negotiate offers.
              </p>
            </div>
            {role === 'PRODUCER' && <Check size={20} className="mt-1 text-brand" />}
          </button>

          <button
            type="button"
            onClick={() => setRole('ARTIST')}
            className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition ${
              role === 'ARTIST'
                ? 'border-brand bg-brand/10'
                : 'border-border bg-surface hover:border-border'
            }`}
            aria-pressed={role === 'ARTIST'}
          >
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground">
              <Mic2 size={20} />
            </div>
            <div className="flex-1">
              <p className="font-black">Artist</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Discover beats, save favorites, link your music.
              </p>
            </div>
            {role === 'ARTIST' && <Check size={20} className="mt-1 text-brand" />}
          </button>
        </div>
      </div>

      {role === 'ARTIST' && (
        <div className="mt-5">
          <p className="text-xs font-bold text-muted-foreground">
            Genres you&apos;re into (optional)
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Up to {MAX_GENRES}. Shapes your Discover feed; you can edit these anytime in Settings.
          </p>
          {suggestedGenres.length > 0 && (
            <div className="mt-3">
              <p className="text-[11px] font-bold text-muted-foreground">Popular on PROD4ME</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {suggestedGenres.map(genre => (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => toggleGenre(genre)}
                    className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-bold text-foreground/80 transition hover:border-brand/60 hover:text-brand"
                  >
                    <Music4 size={12} /> {genre}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3">
            <TagInput
              value={genres}
              onChange={setGenres}
              max={MAX_GENRES}
              suggestType="genre"
              placeholder="Type a genre (trap, drill, jazz...) and hit Enter"
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-xl border border-error/30 bg-error/10 p-3 text-xs font-bold text-error">
          {error}
          {emailTaken && (
            <>
              {' '}
              <Link
                href={`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`}
                className="underline underline-offset-2"
              >
                Log in
              </Link>
            </>
          )}
          {expired && (
            <>
              {' '}
              <Link href="/login" className="underline underline-offset-2">
                Continue with Google again
              </Link>
            </>
          )}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSubmit()}
        disabled={loading || expired}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 text-sm font-black text-brand-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? 'Creating account...' : 'Create account'}
      </button>

      <p className="mt-3 text-center text-xs text-muted-foreground">
        By creating an account you agree to the{' '}
        <Link href="/terms" className="font-bold text-foreground underline underline-offset-2">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="font-bold text-foreground underline underline-offset-2">
          Privacy Policy
        </Link>
        .
      </p>

      <button
        type="button"
        onClick={() => void signOut({ callbackUrl: '/login' })}
        className="mt-4 w-full text-center text-xs font-bold text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        Use a different account
      </button>
    </div>
  )
}

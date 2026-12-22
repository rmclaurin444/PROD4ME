'use client'

import Link from 'next/link'
import { Zap, FlaskConical, AudioLines } from 'lucide-react'
import { getNav, type View } from '@/components/app/nav'
import { ThemeToggle } from '@/components/app/theme-toggle'
import { FeedbackButton } from '@/components/app/feedback'

export function Sidebar({
  view,
  setView,
  isArtist,
  userName,
  userRole,
  onSignOut,
  /** Admin-only: renders the /dev panel link (Analytics in prod, tools in dev). */
  isAdmin,
  /** Unread notification count, shown on the nav item that opens the inbox. */
  unread = 0,
}: {
  view: View
  setView: (v: View) => void
  isArtist: boolean
  userName: string
  userRole: string
  onSignOut: () => void
  isAdmin?: boolean
  unread?: number
}) {
  const nav = getNav(isArtist)

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-border p-6 lg:flex">
      <div className="flex items-center gap-2">
        <div className="grid size-7 place-items-center rounded-md bg-brand text-brand-foreground">
          <Zap size={16} fill="currentColor" />
        </div>
        <span className="text-xl font-black tracking-tighter">
          PROD<span className="text-brand">4</span>ME
        </span>
      </div>

      <nav className="mt-14 flex flex-col gap-2">
        {nav.map(([id, Icon, label]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold ${
              view === id
                ? 'bg-brand text-brand-foreground'
                : 'text-muted-foreground hover:bg-surface-2'
            }`}
          >
            <Icon size={19} />
            {label}
            {id === 'dashboard' && unread > 0 && (
              <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-black text-foreground">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>
        ))}
        {/* Studio lives on its own protected route (/studio) — rendered as a
            routed link for both roles (producers for engineering). */}
        <Link
          href="/studio"
          className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-muted-foreground hover:bg-surface-2/50"
        >
          <AudioLines size={19} />
          Studio
        </Link>
        {isAdmin && (
          <a
            href="/dev"
            className="mt-2 flex items-center gap-3 rounded-xl px-4 py-2 text-xs font-semibold text-muted-foreground/60 hover:bg-surface-2 hover:text-brand"
          >
            <FlaskConical size={14} />
            Dev panel
          </a>
        )}
      </nav>

      <div className="mt-auto rounded-2xl border border-border bg-surface p-4">
        <p className="text-xs font-bold uppercase tracking-widest text-brand">
          {userRole === 'ARTIST' ? 'Artist' : 'Producer'}
        </p>
        <p className="mt-2 truncate text-sm font-semibold">{userName}</p>
        <div className="mt-3">
          <ThemeToggle />
        </div>
        <FeedbackButton className="mt-3 w-full rounded-lg bg-surface-2 px-3 py-2 text-xs font-bold text-left hover:bg-brand hover:text-brand-foreground" />
        <button
          onClick={onSignOut}
          className="mt-3 inline-flex min-h-9 w-full items-center justify-center rounded-lg bg-surface-2 px-3 py-2 text-xs font-bold"
        >
          Sign out
        </button>
      </div>
    </aside>
  )
}

export function MobileNav({
  view,
  setView,
  isArtist,
  unread = 0,
  isAdmin = false,
}: {
  view: View
  setView: (v: View) => void
  isArtist: boolean
  unread?: number
  /** Admin-only: renders the /dev panel link (same as the desktop sidebar). */
  isAdmin?: boolean
}) {
  const nav = getNav(isArtist)

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-border bg-background/85 p-2 backdrop-blur sm:p-3 lg:hidden">
      {nav.map(([id, Icon, label]) => (
        <button
          key={id}
          onClick={() => setView(id)}
          className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-bold"
        >
          <span className="relative shrink-0">
            <Icon size={19} />
            {id === 'dashboard' && unread > 0 && (
              <span className="absolute -right-2 -top-1.5 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[9px] font-black text-brand-foreground">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </span>
          <span className="max-w-full break-words text-center leading-[1.05]">{label}</span>
        </button>
      ))}
      <Link href="/studio" className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-bold">
        <AudioLines size={19} className="shrink-0" />
        <span className="max-w-full break-words text-center leading-[1.05]">Studio</span>
      </Link>
      {isAdmin && (
        <Link href="/dev" className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-bold">
          <FlaskConical size={19} className="shrink-0" />
          <span className="max-w-full break-words text-center leading-[1.05]">Dev</span>
        </Link>
      )}
    </div>
  )
}

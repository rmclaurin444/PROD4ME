'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * In-app feedback form — works for GUESTS and logged-in users.
 *
 *  - message: 10–2000 characters (live counter)
 *  - honeypot: the "website" field is visually hidden; bots that fill it get
 *    a fake success (no row, no email)
 *  - rate limit: 6th submission in an hour → 429 (surfaced with Retry-After)
 */
export function FeedbackButton({ className = '', onClose }: { className?: string; onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [errorText, setErrorText] = useState('')

  // the parent decides whether closing the button should unmount everything
  const close = () => {
    setOpen(false)
    onClose?.()
  }

  async function send() {
    setSending(true)
    setErrorText('')
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, email: email || undefined, website }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not send feedback')
      setSent(true)
      setMessage('')
      setEmail('')
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not send feedback')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className={className}>
        Feedback
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-scrim p-5" onClick={close}>
          <div
            className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-brand">Feedback</p>
                <h2 className="mt-1 text-2xl font-black">Tell us what you think</h2>
              </div>
              <button onClick={close} aria-label="Close feedback">
                <X />
              </button>
            </div>

            {sent ? (
              <div className="mt-8 rounded-2xl border border-success/30 bg-success/10 p-6 text-center">
                <p className="text-sm font-black text-success">Feedback received — thank you!</p>
                <Button onClick={close} className="mt-4 w-full bg-brand text-brand-foreground">
                  Done
                </Button>
              </div>
            ) : (
              <>
                <div className="mt-6">
                  <label className="text-xs font-bold text-muted-foreground">
                    Your message
                    <textarea
                      value={message}
                      onChange={e => setMessage(e.target.value)}
                      rows={5}
                      maxLength={2000}
                      placeholder="Bugs, ideas, anything else — 10 to 2000 characters."
                      className="input mt-2 resize-none"
                      aria-label="Your message"
                    />
                  </label>
                  <p
                    className={`mt-1 text-right text-[10px] font-bold ${
                      message.trim().length < 10 && message.length > 0 ? 'text-warning' : 'text-muted-foreground'
                    }`}
                  >
                    {message.trim().length}/2000
                  </p>
                </div>

                {/* honeypot: visually hidden, off the tab order — bots fill it, humans can't see it */}
                <div className="hidden" aria-hidden="true">
                  <label>
                    Website
                    <input
                      tabIndex={-1}
                      autoComplete="off"
                      value={website}
                      onChange={e => setWebsite(e.target.value)}
                    />
                  </label>
                </div>

                {errorText && (
                  <p className="mt-2 rounded-xl border border-error/30 bg-error/10 p-2 text-xs font-bold text-error">
                    {errorText}
                  </p>
                )}

                <Button
                  onClick={() => void send()}
                  disabled={sending || message.trim().length < 10}
                  className="mt-4 w-full bg-brand text-brand-foreground disabled:opacity-40"
                >
                  {sending ? 'Sending…' : 'Send feedback'}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}

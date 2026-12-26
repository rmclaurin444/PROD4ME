'use client'

import { useState } from 'react'
import { Mail, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'

const TOPIC_OPTIONS = [
  'Account and login',
  'Buying and licenses',
  'Payments, billing, and payouts',
  'Privacy and data requests',
  'Safety and abuse',
  'Something else',
]

const MSG_MIN = 10
const MSG_MAX = 4000

/**
 * Support contact form — replaces the old mailto link on /support. Works for
 * guests and logged-in users; posts to /api/support, which rate-limits,
 * stores the request, and emails the support inbox (replyTo the sender).
 */
export function SupportForm({
  initialName = '',
  initialEmail = '',
  initialTopic = '',
}: {
  initialName?: string
  initialEmail?: string
  initialTopic?: string
} = {}) {
  const [name, setName] = useState(initialName)
  const [email, setEmail] = useState(initialEmail)
  const [topic, setTopic] = useState(
    TOPIC_OPTIONS.includes(initialTopic) ? initialTopic : ''
  )
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // honeypot
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [errorText, setErrorText] = useState('')

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const canSend = emailOk && message.trim().length >= MSG_MIN && message.trim().length <= MSG_MAX

  async function send() {
    setSending(true)
    setErrorText('')
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || undefined,
          email: email.trim(),
          topic: topic || undefined,
          message: message.trim(),
          website,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not send your message')
      setSent(true)
      setName('')
      setEmail('')
      setTopic('')
      setMessage('')
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not send your message')
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <section className="mt-8 rounded-3xl border border-success/30 bg-success/10 p-6">
        <p className="text-sm font-black text-success">Message sent — thank you!</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          We’ve received your message and aim to respond within 1–2 business days to the email you provided.
        </p>
        <Button onClick={() => setSent(false)} className="mt-4 bg-brand text-brand-foreground">
          Send another message
        </Button>
      </section>
    )
  }

  return (
    <section className="mt-8 rounded-3xl border border-border bg-surface p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground">
          <Mail size={18} />
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Email support</p>
          <h2 className="mt-1 text-lg font-black">Send us a message</h2>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-bold text-muted-foreground">
          Name
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={100}
            placeholder="Your name"
            className="input mt-2"
            aria-label="Your name"
          />
        </label>
        <label className="text-xs font-bold text-muted-foreground">
          Email
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            maxLength={254}
            placeholder="you@example.com"
            className="input mt-2"
            aria-label="Your email"
            required
          />
        </label>
      </div>

      <label className="mt-4 block text-xs font-bold text-muted-foreground">
        Topic
        <select
          value={topic}
          onChange={e => setTopic(e.target.value)}
          className="input mt-2 min-h-11 w-full"
          aria-label="Topic"
        >
          <option value="">Choose a topic (optional)</option>
          {TOPIC_OPTIONS.map(option => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>

      <div className="mt-4">
        <label className="text-xs font-bold text-muted-foreground">
          Message
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            rows={6}
            maxLength={MSG_MAX}
            placeholder="Type your message here…"
            className="input mt-2 resize-none"
            aria-label="Your message"
          />
        </label>
        <p
          className={`mt-1 text-right text-[10px] font-bold ${
            message.trim().length < MSG_MIN && message.length > 0 ? 'text-warning' : 'text-muted-foreground'
          }`}
        >
          {message.trim().length}/{MSG_MAX}
        </p>
      </div>

      {/* honeypot: visually hidden, off the tab order — bots fill it, humans can't see it */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
        </label>
      </div>

      {errorText && (
        <p className="mt-3 rounded-xl border border-error/30 bg-error/10 p-2 text-xs font-bold text-error">
          {errorText}
        </p>
      )}

      <Button
        onClick={() => void send()}
        disabled={sending || !canSend}
        className="mt-4 inline-flex items-center gap-2 bg-brand text-brand-foreground disabled:opacity-40"
      >
        <Send size={15} />
        {sending ? 'Sending…' : 'Send message'}
      </Button>

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Include the email address or username on your account, what happened, and any relevant order or beat details. For
        security, never send your password, full card number, or verification codes.
      </p>
    </section>
  )
}

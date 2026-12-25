import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Check, Lock, Music2 } from 'lucide-react'
import { auth } from '@/lib/auth'
import { getBeat } from '@/lib/beats'
import { formatMoney, dollarsToCents } from '@/lib/money'
import { BeatCover } from '@/components/app/beat-cover'
import { BeatPreviewAudio } from '@/components/app/beat-preview-audio'
import { StoryShareButton } from '@/components/app/story-share-button'

export const dynamic = 'force-dynamic'

type BeatPageProps = {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: BeatPageProps) {
  const { id } = await params
  const beat = await getBeat(id)
  if (!beat) return { title: 'Beat not found' }
  if (beat.visibility === 'PRIVATE') {
    const session = await auth()
    if (session?.user?.id !== beat.producerId) return { title: 'Beat not found' }
  }
  return {
    title: beat.title,
    description: `${beat.title} by @${beat.producer} — license options and preview.`,
  }
}

export default async function BeatPage({ params }: BeatPageProps) {
  const { id } = await params
  const beat = await getBeat(id)
  if (!beat) notFound()

  const session = await auth()
  if (beat.visibility === 'PRIVATE' && session?.user?.id !== beat.producerId) notFound()
  const loggedIn = Boolean(session?.user?.id)
  const role = (session?.user as { role?: string } | undefined)?.role
  const isProducer = role === 'PRODUCER'
  const nonExclusivePrice = beat.price === 0 ? 'Free' : formatMoney(dollarsToCents(beat.price))
  const exclusiveAvailable = beat.exclusivePriceCents !== null && !beat.exclusiveSold
  const exclusivePrice = beat.exclusivePriceCents !== null ? formatMoney(beat.exclusivePriceCents) : null
  const purchaseHref = loggedIn
    ? `/?open=beat&id=${encodeURIComponent(beat.id)}`
    : `/login?callbackUrl=${encodeURIComponent(`/beats/${beat.id}`)}`

  return (
    <main className="min-h-screen bg-background px-5 py-6 text-foreground md:px-10">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/explore"
          tabIndex={0}
          className="inline-flex min-h-6 items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={16} /> Back to Explore
        </Link>

        <div className="mt-5 overflow-hidden rounded-3xl border border-border bg-surface">
          <div className="relative h-56 w-full md:h-72">
            <BeatCover
              artUrl={beat.artUrl}
              artPreset={beat.artPreset}
              title={beat.title}
              variant="feed"
              className="absolute inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-white/80">
                @{beat.producer}
              </p>
              <h1 className="mt-1 text-3xl font-black tracking-tighter md:text-5xl">{beat.title}</h1>
            </div>
          </div>

          <div className="grid gap-8 p-6 md:grid-cols-[1.4fr_1fr] md:p-8">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                {beat.tags.map(tag => (
                  <span key={tag} className="rounded-full bg-surface-2 px-2.5 py-1">
                    #{tag.replace(/\s+/g, '')}
                  </span>
                ))}
                {beat.bpm && <span className="rounded-md bg-surface-2 px-2 py-1">{beat.bpm} BPM</span>}
                {beat.musicalKey && (
                  <span className="rounded-md bg-surface-2 px-2 py-1">{beat.musicalKey}</span>
                )}
                <span className="rounded-md bg-surface-2 px-2 py-1">
                  {beat.streams.toLocaleString()} streams
                </span>
              </div>

              <div className="mt-6">
                <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Preview
                </p>
                <BeatPreviewAudio src={beat.audioUrl} title={beat.title} />
                {loggedIn && (
                  <div className="mt-3">
                    <StoryShareButton beat={beat} />
                  </div>
                )}
              </div>

              <p className="mt-6 rounded-2xl border border-border bg-surface-2/60 p-4 text-sm text-muted-foreground">
                Licenses are one-time payments. The non-exclusive license lets you release and
                distribute the beat while the producer keeps selling it. The exclusive license is
                sold once and removes the beat from sale after purchase.
              </p>
            </div>

            <aside className="rounded-2xl border border-border bg-background p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                License options
              </p>

              <div className="mt-4 flex flex-col gap-3">
                <div className="rounded-xl border border-border bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-black">Non-exclusive</p>
                      <p className="mt-1 text-xs text-muted-foreground">One-time license</p>
                    </div>
                    <span className="text-sm font-black">{nonExclusivePrice}</span>
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Check size={14} className="shrink-0 text-brand" />
                    Producer can keep licensing the beat.
                  </p>
                </div>

                {beat.exclusivePriceCents !== null && (
                  <div className="rounded-xl border border-border bg-surface p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-black">Exclusive</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {beat.exclusiveSold ? 'Sold — no longer available' : 'One-time exclusive buyout'}
                        </p>
                      </div>
                      <span className="text-sm font-black">{exclusivePrice}</span>
                    </div>
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                      {exclusiveAvailable ? (
                        <>
                          <Check size={14} className="shrink-0 text-brand" />
                          Beat is removed from sale once purchased.
                        </>
                      ) : (
                        <>
                          <Lock size={14} className="shrink-0" />
                          This exclusive has already been sold.
                        </>
                      )}
                    </p>
                  </div>
                )}
              </div>

              {beat.producerAcceptsPayments === false && (
                <p className="mt-4 rounded-xl border border-border bg-surface-2 p-3 text-xs font-semibold text-muted-foreground">
                  This producer isn&apos;t accepting payments yet.
                </p>
              )}

              {isProducer ? (
                <p className="mt-5 rounded-xl border border-border bg-surface-2 p-3 text-center text-sm font-semibold text-muted-foreground">
                  Only artist accounts can buy licenses.
                </p>
              ) : (
                <Link
                  href={purchaseHref}
                  tabIndex={0}
                  className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 text-sm font-black text-brand-foreground"
                >
                  <Music2 size={16} />
                  {loggedIn ? 'Open in app to buy' : 'Log in to buy or make an offer'}
                </Link>
              )}
              {!loggedIn && (
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  New to PROD4ME?{' '}
                  <Link href="/signup" className="font-bold text-brand underline underline-offset-2">
                    Create an account
                  </Link>
                </p>
              )}
            </aside>
          </div>
        </div>
      </div>
    </main>
  )
}

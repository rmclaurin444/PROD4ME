'use client'

import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { ShareStoryModal } from '@/components/app/share-story-modal'
import { trackEvent } from '@/lib/recommendations/track'
import type { ShapedBeat } from '@/lib/beats'

/** Public beat page entry point for the Instagram Story video share flow. */
export function StoryShareButton({ beat }: { beat: ShapedBeat }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-black text-foreground transition hover:bg-surface-2"
      >
        <Share2 size={14} /> Share to Instagram Story
      </button>
      {open && (
        <ShareStoryModal
          key={beat.id}
          beat={beat}
          onClose={() => setOpen(false)}
          onShared={() => trackEvent(beat.id, 'SHARE', { channel: 'instagram_story' })}
        />
      )}
    </>
  )
}

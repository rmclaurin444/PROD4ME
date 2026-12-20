'use client'

import { useEffect, useRef, useState } from 'react'
import { isAudioUnavailable } from '@/lib/audio-state'

export function BeatPreviewAudio({ src, title }: { src: string; title: string }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [failed, setFailed] = useState(false)

  // The <audio> is server-rendered and starts loading before hydration, so an
  // error can fire before onError is attached. After mount (and on src change),
  // read the element's own state to catch an error that was already missed.
  useEffect(() => {
    if (isAudioUnavailable(audioRef.current)) setFailed(true)
  }, [src])

  return (
    <div>
      <audio
        ref={audioRef}
        controls
        preload="metadata"
        src={src}
        aria-label={`Preview ${title}`}
        onError={() => setFailed(true)}
        onCanPlay={() => setFailed(false)}
        className="w-full"
      />
      {failed && (
        <p role="status" className="mt-2 text-sm font-semibold text-muted-foreground">
          Preview unavailable
        </p>
      )}
    </div>
  )
}

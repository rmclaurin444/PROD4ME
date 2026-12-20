'use client'

import { useState } from 'react'

export function BeatPreviewAudio({ src, title }: { src: string; title: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <div>
      <audio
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

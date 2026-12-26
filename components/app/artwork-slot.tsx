'use client'

import { useState } from 'react'
import { ImagePlus, X } from 'lucide-react'

export const ARTWORK_PRESETS = [
  { id: 'acid', label: 'Acid', css: 'linear-gradient(135deg,#d6ff4b 0%,#0f5132 100%)' },
  { id: 'ember', label: 'Ember', css: 'linear-gradient(135deg,#ff7f66 0%,#3b0f0d 100%)' },
  { id: 'neon', label: 'Neon', css: 'linear-gradient(135deg,#38e8d0 0%,#0b3f6b 100%)' },
  { id: 'violet', label: 'Violet', css: 'linear-gradient(135deg,#a78bfa 0%,#2e1065 100%)' },
  { id: 'mono', label: 'Mono', css: 'linear-gradient(135deg,#f5f5f5 0%,#111111 100%)' },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(135deg,#fbbf24 0%,#7c2d12 100%)' },
]

export function ArtworkSlot({
  file,
  onFile,
  previewUrl,
  onClearFile,
  presetId,
  onPreset,
  allowClear = true,
  uploadLabel = 'Upload cover artwork',
}: {
  file: File | null
  onFile: (file: File) => void
  previewUrl: string | null
  onClearFile: () => void
  presetId: string | null
  onPreset: (id: string) => void
  allowClear?: boolean
  uploadLabel?: string
}) {
  const [dragging, setDragging] = useState(false)

  const activePreset = ARTWORK_PRESETS.find(p => p.id === presetId) ?? ARTWORK_PRESETS[0]
  const showUpload = Boolean(previewUrl)

  return (
    <div>
      <p className="mb-2 text-xs font-bold text-muted-foreground">Cover artwork</p>

      <div
        onDragOver={e => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault()
          setDragging(false)
          const dropped = e.dataTransfer.files?.[0]
          if (dropped) onFile(dropped)
        }}
        className={`relative grid aspect-square w-full place-items-center overflow-hidden rounded-2xl border border-dashed transition focus-within:ring-2 focus-within:ring-brand ${
          dragging ? 'border-white bg-white/10' : 'border-white/20 bg-white/[.03]'
        }`}
        style={showUpload ? undefined : { background: activePreset.css }}
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime,.mov"
          aria-label={uploadLabel}
          className="absolute inset-0 z-[1] size-full cursor-pointer opacity-0"
          onChange={e => {
            const picked = e.target.files?.[0]
            if (picked) onFile(picked)
            e.target.value = ''
          }}
        />
        {showUpload ? (
          <>
            {file?.type.startsWith('video') || /\.(mp4|webm|mov)(\?|$)/i.test(previewUrl!) ? (
              <video src={previewUrl!} className="size-full object-cover" muted loop autoPlay playsInline />
            ) : (
              <img src={previewUrl!} alt="Artwork preview" className="size-full object-cover" />
            )}
            {/* scrim over artwork — stays dark in both modes */}
            {allowClear && (
              <button
                onClick={e => {
                  e.stopPropagation()
                  onClearFile()
                }}
                aria-label="Remove artwork"
                className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-full bg-black/70 text-white"
              >
                <X size={14} />
              </button>
            )}
          </>
        ) : (
          <div className="pointer-events-none text-center text-white">
            {/* content sits on artwork / preset gradients — stays white */}
            <ImagePlus className="mx-auto mb-2 opacity-80" size={22} />
            <p className="text-xs font-bold">Upload image, GIF or video</p>
            <p className="mt-0.5 text-[11px] opacity-70">or pick a preset below</p>
          </div>
        )}

      </div>

      {!showUpload && (
        <div className="mt-3 grid grid-cols-6 gap-2">
          {ARTWORK_PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => onPreset(p.id)}
              aria-label={`Use ${p.label} preset`}
              aria-pressed={presetId === p.id}
              title={p.label}
              className={`aspect-square rounded-lg border-2 transition ${
                presetId === p.id ? 'border-brand' : 'border-transparent hover:border-border'
              }`}
              style={{ background: p.css }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

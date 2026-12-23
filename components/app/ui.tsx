'use client'

import { useState } from 'react'
import { getInitials } from '@/components/app/data'

export function Avatar({
  text,
  src,
  size = 'size-9',
  alt,
  className = '',
}: {
  text: string
  src?: string | null
  size?: string
  /** Accessible label; pass "" when adjacent text already names the person. */
  alt?: string
  className?: string
}) {
  // Remember which URL failed so a new URL gets a fresh chance to load.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = Boolean(src && failedSrc !== src)

  if (showImage) {
    return (
      <img
        src={src!}
        alt={alt ?? text}
        onError={() => setFailedSrc(src ?? null)}
        draggable={false}
        className={`${size} shrink-0 rounded-full bg-surface-2 object-cover ${className}`}
      />
    )
  }
  return (
    <div
      aria-label={alt && alt.length > 0 ? alt : undefined}
      aria-hidden={alt === '' ? true : undefined}
      className={`${size} grid shrink-0 place-items-center overflow-hidden rounded-full bg-brand p-0.5 text-center text-xs font-black leading-none text-brand-foreground ${className}`}
    >
      {getInitials(text)}
    </div>
  )
}

export function TagPills({
  tags,
  onTag,
  nowrap = false,
}: {
  tags: string[]
  onTag?: (tag: string) => void
  nowrap?: boolean
}) {
  return (
    <div className={`flex ${nowrap ? 'flex-nowrap' : 'flex-wrap'} gap-2`}>
      {tags.map(tag => (
        <button
          key={tag}
          type="button"
          onClick={() => onTag?.(tag)}
          className="shrink-0 whitespace-nowrap rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold hover:bg-brand hover:text-brand-foreground"
        >
          #{tag.replaceAll(' ', '')}
        </button>
      ))}
    </div>
  )
}

import { createHash, createHmac } from 'node:crypto'
import { DEFAULT_PREVIEW_VARIANT_COUNT, PREVIEW_PREFIX } from './config.ts'

/** Server-only deterministic keys for the preview variant cache. */

export function getPreviewVariantCount(): number {
  const raw = Number.parseInt(process.env.PREVIEW_VARIANT_COUNT ?? '', 10)
  if (!Number.isFinite(raw)) return DEFAULT_PREVIEW_VARIANT_COUNT
  return Math.max(1, Math.min(128, raw))
}

function watermarkSecret(): string {
  return (
    process.env.PLAYBACK_WATERMARK_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    'prod4me-dev-preview-watermark-secret'
  )
}

/** Stable variant slot for one playback session + beat. */
export function previewVariantSlot(
  sessionId: string,
  beatId: string,
  count = getPreviewVariantCount()
): number {
  const hash = createHash('sha256').update(`${sessionId}:${beatId}`).digest()
  return hash.readUInt32BE(0) % Math.max(1, count)
}

/** 128-bit hex payload embedded into every render of this beat + slot. */
export function previewVariantPayload(beatId: string, slot: number): string {
  return createHmac('sha256', watermarkSecret())
    .update(`preview-variant:v1:${beatId}:${slot}`)
    .digest('hex')
    .slice(0, 32)
}

export function previewVariantObjectKey(
  producerId: string,
  beatId: string,
  slot: number
): string {
  return `${PREVIEW_PREFIX}/${producerId}/${beatId}/full/variants/${slot}.m4a`
}

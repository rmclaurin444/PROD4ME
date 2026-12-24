import { describe, expect, it } from 'vitest'
import {
  isValidPreviewStart,
  normalizePreviewStart,
  previewAudioUrl,
  PREVIEW_MAX_SECONDS,
  PREVIEW_START_MAX_SECONDS,
} from './config.ts'
import { computePeaksFromPcm16 } from './audio-tools.ts'
import { isValidWatermarkPayload } from './watermark.ts'

describe('preview config', () => {
  it('only exposes playback URL when a ready preview key exists', () => {
    expect(previewAudioUrl('beat 1', 'READY', 'previews/u/b/base.flac')).toBe(
      '/api/playback/beat%201'
    )
    expect(previewAudioUrl('b1', 'PENDING', 'previews/u/b/base.flac')).toBe('')
    expect(previewAudioUrl('b1', 'FAILED', 'previews/u/b/base.flac')).toBe('')
    expect(previewAudioUrl('b1', 'READY', null)).toBe('')
  })

  it('validates and bounds preview start seconds', () => {
    expect(isValidPreviewStart(0)).toBe(true)
    expect(isValidPreviewStart(42)).toBe(true)
    expect(isValidPreviewStart(PREVIEW_START_MAX_SECONDS)).toBe(true)
    expect(isValidPreviewStart(PREVIEW_START_MAX_SECONDS + 1)).toBe(false)
    expect(isValidPreviewStart(-1)).toBe(false)
    expect(isValidPreviewStart(1.5)).toBe(false)
    expect(isValidPreviewStart('12')).toBe(false)

    expect(normalizePreviewStart(-5)).toBe(0)
    expect(normalizePreviewStart(12.9)).toBe(12)
    expect(normalizePreviewStart(999999)).toBe(PREVIEW_START_MAX_SECONDS)
    expect(normalizePreviewStart('nope')).toBe(0)
    expect(PREVIEW_MAX_SECONDS).toBe(60)
  })

  it('marks only a 32-hex 128-bit payload as valid', () => {
    expect(isValidWatermarkPayload('0123456789abcdef0123456789abcdef')).toBe(true)
    expect(isValidWatermarkPayload('0123456789ABCDEF0123456789ABCDEF')).toBe(true)
    expect(isValidWatermarkPayload('abc')).toBe(false)
    expect(isValidWatermarkPayload('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz')).toBe(false)
  })
})

describe('computePeaksFromPcm16', () => {
  it('normalizes max amplitude per bar', () => {
    const samples = new Int16Array(800)
    samples.fill(1000)
    samples[300] = 32767
    const pcm = Buffer.from(samples.buffer)
    const peaks = computePeaksFromPcm16(pcm, 4)
    expect(peaks).toHaveLength(4)
    expect(Math.max(...peaks)).toBe(1)
    expect(peaks.every(p => p >= 0 && p <= 1)).toBe(true)
  })

  it('returns zeros for empty audio', () => {
    const peaks = computePeaksFromPcm16(Buffer.alloc(0), 8)
    expect(peaks).toEqual(Array(8).fill(0))
  })
})

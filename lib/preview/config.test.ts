import { describe, expect, it } from 'vitest'
import {
  isValidPreviewStart,
  normalizePreviewStart,
  previewAudioUrl,
  PREVIEW_MAX_SECONDS,
  PREVIEW_START_MAX_SECONDS,
} from './config.ts'
import { computePeaksFromPcm16, computePeaksFromWavBuffer } from './audio-tools.ts'
import { isValidWatermarkPayload } from './watermark.ts'
import {
  previewVariantObjectKey,
  previewVariantPayload,
  previewVariantSlot,
} from './variant-keys.ts'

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

  it('parses canonical 16-bit stereo WAV peaks without ffmpeg', () => {
    const frames = 400
    const channels = 2
    const data = Buffer.alloc(frames * channels * 2)
    for (let i = 0; i < frames; i++) {
      const v = i === 123 ? 32767 : 1000
      data.writeInt16LE(v, i * 4)
      data.writeInt16LE(v, i * 4 + 2)
    }
    const header = Buffer.alloc(44)
    header.write('RIFF', 0, 'ascii')
    header.writeUInt32LE(36 + data.length, 4)
    header.write('WAVE', 8, 'ascii')
    header.write('fmt ', 12, 'ascii')
    header.writeUInt32LE(16, 16)
    header.writeUInt16LE(1, 20)
    header.writeUInt16LE(channels, 22)
    header.writeUInt32LE(44100, 24)
    header.writeUInt32LE(44100 * channels * 2, 28)
    header.writeUInt16LE(channels * 2, 32)
    header.writeUInt16LE(16, 34)
    header.write('data', 36, 'ascii')
    header.writeUInt32LE(data.length, 40)
    const peaks = computePeaksFromWavBuffer(Buffer.concat([header, data]), 4)
    expect(peaks).toHaveLength(4)
    expect(Math.max(...peaks)).toBe(1)
    expect(() => computePeaksFromWavBuffer(Buffer.alloc(10))).toThrow()
  })
})

describe('preview variant cache keys', () => {
  it('maps a session + beat to a stable bounded slot', () => {
    const a = previewVariantSlot('session-a', 'beat-1', 16)
    const b = previewVariantSlot('session-a', 'beat-1', 16)
    expect(a).toBe(b)
    expect(a).toBeGreaterThanOrEqual(0)
    expect(a).toBeLessThan(16)
    expect(previewVariantSlot('session-b', 'beat-1', 1)).toBe(0)
  })

  it('derives deterministic 128-bit payloads and slot object keys', () => {
    const payload = previewVariantPayload('beat-1', 3)
    expect(isValidWatermarkPayload(payload)).toBe(true)
    expect(previewVariantPayload('beat-1', 3)).toBe(payload)
    expect(previewVariantPayload('beat-1', 4)).not.toBe(payload)
    expect(previewVariantObjectKey('user-1', 'beat-1', 3)).toContain(
      '/beat-1/variants/3.m4a'
    )
  })
})

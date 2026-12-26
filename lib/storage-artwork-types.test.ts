import { describe, expect, it } from 'vitest'
import { ARTWORK_MIME_TYPES, UPLOAD_RULES, extensionFromMime } from './storage'

describe('artwork video cover uploads', () => {
  it('accepts QuickTime .mov covers', () => {
    expect(ARTWORK_MIME_TYPES).toContain('video/quicktime')
    expect(UPLOAD_RULES.artwork.mimes).toContain('video/quicktime')
  })

  it('stores .mov object keys with the right extension', () => {
    expect(extensionFromMime('video/quicktime')).toBe('mov')
  })

  it('accepts webm covers as declared', () => {
    expect(UPLOAD_RULES.artwork.mimes).toContain('video/webm')
    expect(extensionFromMime('video/webm')).toBe('webm')
  })
})

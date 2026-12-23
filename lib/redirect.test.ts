import { describe, expect, it } from 'vitest'
import { safeCallbackPath } from './redirect'

describe('safeCallbackPath', () => {
  it('keeps safe relative paths with query and hash', () => {
    expect(safeCallbackPath('/beats/123?ref=email#top')).toBe('/beats/123?ref=email#top')
    expect(safeCallbackPath('/?open=library')).toBe('/?open=library')
  })

  it('rejects external, protocol-relative and backslash targets', () => {
    expect(safeCallbackPath('https://evil.example/x')).toBe('/')
    expect(safeCallbackPath('//evil.example/x')).toBe('/')
    expect(safeCallbackPath('/\\evil.example')).toBe('/')
    expect(safeCallbackPath('javascript:alert(1)')).toBe('/')
  })

  it('falls back for empty or malformed input', () => {
    expect(safeCallbackPath(null)).toBe('/')
    expect(safeCallbackPath(undefined, '/explore')).toBe('/explore')
    expect(safeCallbackPath('   ', '/explore')).toBe('/explore')
  })
})

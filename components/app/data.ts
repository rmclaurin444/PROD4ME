export function formatCount(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

export const themes = [
  { id: 'acid', accent: '#d6ff4b', bg: '#101010', text: '#f7f7f2' },
  { id: 'cyan', accent: '#38e8d0', bg: '#071514', text: '#edfffc' },
  { id: 'coral', accent: '#ff7f66', bg: '#1b0f0d', text: '#fff5f1' },
  { id: 'blue', accent: '#70a7ff', bg: '#0c1220', text: '#f2f6ff' }
]

export type Theme = (typeof themes)[number]

const HEX_COLOR = /^#[0-9a-f]{6}$/i

/** Resolve a stored profile theme: preset id, custom JSON, or acid fallback. */
export function resolveTheme(raw: string | null | undefined): Theme {
  const value = (raw ?? '').trim()
  const preset = themes.find(t => t.id === value)
  if (preset) return preset
  if (value.startsWith('{')) {
    try {
      const parsed = JSON.parse(value) as { accent?: unknown; bg?: unknown; text?: unknown }
      if (
        typeof parsed.accent === 'string' &&
        typeof parsed.bg === 'string' &&
        typeof parsed.text === 'string' &&
        HEX_COLOR.test(parsed.accent) &&
        HEX_COLOR.test(parsed.bg) &&
        HEX_COLOR.test(parsed.text)
      ) {
        return { id: 'custom', accent: parsed.accent, bg: parsed.bg, text: parsed.text }
      }
    } catch {
      // malformed stored theme falls back to the default preset
    }
  }
  return themes[0]
}

export function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

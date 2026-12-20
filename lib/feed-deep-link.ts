export type PendingBeatLink = { id?: string; title?: string }

/**
 * Prompt 21: ?open=beat / legacy ?beat= links must wait until the first feed
 * load or session restore has settled. Otherwise the feed response can land
 * second and replace the requested beat.
 */
export function takePendingBeatLink(
  feedInitialized: boolean,
  pendingRef: { current: PendingBeatLink | null }
): PendingBeatLink | null {
  if (!feedInitialized || !pendingRef.current) return null
  const pending = pendingRef.current
  pendingRef.current = null
  return pending
}

/** Place an explicitly opened beat (even an older beat not in the feed page). */
export function placeOpenedBeat<T extends { id: string }>(
  beats: T[],
  opened: T
): { beats: T[]; index: number } {
  const index = beats.findIndex(beat => beat.id === opened.id)
  if (index >= 0) return { beats, index }
  return { beats: [opened, ...beats.filter(beat => beat.id !== opened.id)], index: 0 }
}

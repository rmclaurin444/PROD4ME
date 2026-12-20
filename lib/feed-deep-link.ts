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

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

/**
 * Mount ordering for the feed shell. React Strict Mode (dev) runs every mount
 * effect mount → cleanup → mount with the SAME first-render state, so:
 *  - the first persist would write the empty initial feed over the saved
 *    session before restore's state lands, and the re-run of restore would
 *    then find nothing and fetch a fresh feed that replaces the restored
 *    (and deep-linked) beat;
 *  - a one-shot "skip the first tag effect" flag is used up by the first run,
 *    so the re-run fires a fresh feed load.
 * Keep one guard per shell mount in a ref (refs survive the Strict Mode
 * re-run) and route those decisions through it.
 */
export type FeedMountGuard = {
  /** restore (or the first load) has already run for this shell mount */
  restoreClaimed: boolean
  /** the feed tag the tag effect last saw */
  handledTag: string | null
  /** a tag that restore put into state; arriving at it is not a user change */
  restoredTag: string | null
}

export function createFeedMountGuard(initialTag: string | null = null): FeedMountGuard {
  return { restoreClaimed: false, handledTag: initialTag, restoredTag: null }
}

/** True exactly once per shell mount: only that run restores or loads. */
export function claimRestore(guard: FeedMountGuard): boolean {
  if (guard.restoreClaimed) return false
  guard.restoreClaimed = true
  return true
}

/** Restore set the feed tag itself; that state change must not reload the feed. */
export function noteRestoredTag(guard: FeedMountGuard, tag: string | null): void {
  guard.restoredTag = tag === guard.handledTag ? null : tag
}

/** The tag effect loads only on a real tag change, never on a mount re-run. */
export function claimTagChange(guard: FeedMountGuard, tag: string | null): boolean {
  if (tag === guard.handledTag) return false
  guard.handledTag = tag
  const restored = guard.restoredTag
  guard.restoredTag = null
  return !(restored !== null && tag === restored)
}

/**
 * openBeat clears the tag itself when it injects an opened beat; that state
 * change must not reload the feed (or bring back a return feed) over the
 * opened beat. Call before setFeedTag(null).
 */
export function noteTagClearedByOpen(guard: FeedMountGuard): void {
  guard.handledTag = null
  guard.restoredTag = null
}

/**
 * Persist writes nothing before the first restore/load has settled: until
 * then the state is the empty initial feed, and writing it would erase the
 * saved session that restore has not applied yet.
 */
export function shouldPersistFeedSession(feedInitialized: boolean): boolean {
  return feedInitialized
}

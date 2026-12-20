// Pure helpers for the beat preview player. No React or DOM globals here, so
// node tests can import this file directly.

/** HTMLMediaElement.NETWORK_NO_SOURCE: no usable source was found. */
export const NETWORK_NO_SOURCE = 3

/** The parts of an HTMLMediaElement the unavailable check reads. */
export type AudioStateLike = {
  error: unknown
  networkState: number
}

/**
 * True when the element has already given up on its source. The server-rendered
 * <audio src> starts loading before React hydrates, so a fast 404 can fire its
 * `error` event before `onError` is attached; this reads the state it left behind.
 */
export function isAudioUnavailable(el: AudioStateLike | null | undefined): boolean {
  if (!el) return false
  return el.error != null || el.networkState === NETWORK_NO_SOURCE
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAudioUnavailable, NETWORK_NO_SOURCE } from '../lib/audio-state.ts'

// HTMLMediaElement network states: EMPTY 0, IDLE 1, LOADING 2, NO_SOURCE 3.

test('NETWORK_NO_SOURCE matches HTMLMediaElement.NETWORK_NO_SOURCE (3)', () => {
  assert.equal(NETWORK_NO_SOURCE, 3)
})

test('a missing element is not unavailable', () => {
  assert.equal(isAudioUnavailable(null), false)
  assert.equal(isAudioUnavailable(undefined), false)
})

test('an error already set on the element means unavailable', () => {
  // MediaError code 4 = MEDIA_ERR_SRC_NOT_SUPPORTED (what a 404 src gives)
  assert.equal(isAudioUnavailable({ error: { code: 4 }, networkState: 1 }), true)
})

test('networkState NO_SOURCE means unavailable even before error is set', () => {
  assert.equal(isAudioUnavailable({ error: null, networkState: 3 }), true)
})

test('a loading or idle element with no error is available', () => {
  assert.equal(isAudioUnavailable({ error: null, networkState: 0 }), false)
  assert.equal(isAudioUnavailable({ error: null, networkState: 1 }), false)
  assert.equal(isAudioUnavailable({ error: null, networkState: 2 }), false)
})

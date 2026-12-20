import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  placeOpenedBeat,
  takePendingBeatLink,
  type PendingBeatLink,
} from '../lib/feed-deep-link.ts'

test('deep-linked beat waits for a delayed initial feed load', async () => {
  const pendingRef: { current: PendingBeatLink | null } = {
    current: { id: 'target-beat' },
  }
  let releaseFeed!: () => void
  const delayedFeed = new Promise<void>(resolve => {
    releaseFeed = resolve
  })
  const opened: string[] = []

  const applyAfterFeed = (async () => {
    await delayedFeed
    const pending = takePendingBeatLink(true, pendingRef)
    if (pending?.id) opened.push(pending.id)
  })()

  assert.deepEqual(opened, [], 'nothing opens before the initial feed settles')
  releaseFeed()
  await applyAfterFeed

  assert.deepEqual(opened, ['target-beat'], 'requested beat wins after delayed load')
  assert.equal(pendingRef.current, null, 'pending request is cleared after applying')
})

test('duplicate mount load does not mark feed ready before the real load ends', async () => {
  const pendingRef: { current: PendingBeatLink | null } = {
    current: { id: 'target-beat' },
  }
  let releaseFeed!: () => void
  const sharedLoad = new Promise<void>(resolve => {
    releaseFeed = resolve
  })
  let feedInitialized = false
  const completed: string[] = []

  // Strict Mode invokes the mount effect twice; both wait on the same flight.
  const first = sharedLoad.finally(() => {
    feedInitialized = true
    const pending = takePendingBeatLink(feedInitialized, pendingRef)
    if (pending?.id) completed.push(pending.id)
  })
  const second = sharedLoad.finally(() => {
    feedInitialized = true
  })

  assert.equal(feedInitialized, false)
  assert.equal(takePendingBeatLink(feedInitialized, pendingRef), null)
  releaseFeed()
  await Promise.all([first, second])
  assert.deepEqual(completed, ['target-beat'])
})

test('older beat missing from the loaded feed is injected at the front', () => {
  const loaded = Array.from({ length: 50 }, (_, i) => ({ id: `new-${i}`, title: `Beat ${i}` }))
  const older = { id: 'older-60', title: 'Bulk 60' }
  const placed = placeOpenedBeat(loaded, older)
  assert.equal(placed.index, 0)
  assert.equal(placed.beats[0].id, 'older-60')
  assert.equal(placed.beats.length, 51)
  // Next beat still works from the requested beat.
  assert.equal(placed.beats[placed.index + 1].id, 'new-0')
  // Already-loaded beats keep their position instead of duplicating.
  const existing = placeOpenedBeat(loaded, loaded[7])
  assert.equal(existing.index, 7)
  assert.equal(existing.beats.length, 50)
})

test('deep-linked beat is not consumed until the feed is initialized', () => {
  const pendingRef: { current: PendingBeatLink | null } = {
    current: { title: 'Rec Beat G0K0' },
  }
  assert.equal(takePendingBeatLink(false, pendingRef), null)
  assert.deepEqual(takePendingBeatLink(true, pendingRef), { title: 'Rec Beat G0K0' })
  assert.equal(takePendingBeatLink(true, pendingRef), null)
})

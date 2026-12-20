import { test } from 'node:test'
import assert from 'node:assert/strict'
import { takePendingBeatLink, type PendingBeatLink } from '../lib/feed-deep-link.ts'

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

test('deep-linked beat is not consumed until the feed is initialized', () => {
  const pendingRef: { current: PendingBeatLink | null } = {
    current: { title: 'Rec Beat G0K0' },
  }
  assert.equal(takePendingBeatLink(false, pendingRef), null)
  assert.deepEqual(takePendingBeatLink(true, pendingRef), { title: 'Rec Beat G0K0' })
  assert.equal(takePendingBeatLink(true, pendingRef), null)
})

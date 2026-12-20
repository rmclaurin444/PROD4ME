import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  claimRestore,
  claimTagChange,
  createFeedMountGuard,
  noteRestoredTag,
  noteTagClearedByOpen,
  placeOpenedBeat,
  shouldPersistFeedSession,
  takePendingBeatLink,
  type FeedMountGuard,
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

// ---------------------------------------------------------------------------
// T02: mount ordering under React Strict Mode.
//
// A small model of the app shell's mount effects, in declaration order:
// restore → pending deep link → persist → tag. React Strict Mode (dev) runs
// them mount → cleanup → mount against the SAME first-render state; state
// updates land only after the commit. `strict: false` is the production
// build. `logic` lets the same model run the pre-T02 decisions, to show the
// model reproduces the bug seen in the browser.

type Beat = { id: string }
type Snap = { beats: Beat[]; index: number; tag: string | null; initialized: boolean }
type Saved = { beats: Beat[]; index: number; tag: string | null; savedAt: number }

type MountLogic = {
  create: () => FeedMountGuard & { skipFirstTag?: boolean }
  claimRestore: (guard: FeedMountGuard & { skipFirstTag?: boolean }) => boolean
  noteRestoredTag: (guard: FeedMountGuard & { skipFirstTag?: boolean }, tag: string | null) => void
  claimTagChange: (guard: FeedMountGuard & { skipFirstTag?: boolean }, tag: string | null) => boolean
  shouldPersist: (initialized: boolean) => boolean
  noteTagClearedByOpen: (guard: FeedMountGuard & { skipFirstTag?: boolean }) => void
}

const currentLogic: MountLogic = {
  create: () => createFeedMountGuard(null),
  claimRestore,
  noteRestoredTag,
  claimTagChange,
  shouldPersist: shouldPersistFeedSession,
  noteTagClearedByOpen,
}

/** The decisions app-shell made before T02 (skip-first flag, no guards). */
const legacyLogic: MountLogic = {
  create: () => ({ ...createFeedMountGuard(null), skipFirstTag: true }),
  claimRestore: () => true,
  noteRestoredTag: guard => {
    guard.skipFirstTag = true
  },
  claimTagChange: guard => {
    if (guard.skipFirstTag) {
      guard.skipFirstTag = false
      return false
    }
    return true
  },
  shouldPersist: () => true,
  noteTagClearedByOpen: () => {},
}

const KEY = 'prod4me-feed:user:foryou'
const beatsOf = (prefix: string, n: number): Beat[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${i}` }))

function mountShell(opts: {
  storage: Map<string, string>
  page: Beat[]
  strict: boolean
  deepLinkId?: string
  logic?: MountLogic
}) {
  const logic = opts.logic ?? currentLogic
  const guard = logic.create()
  const pendingRef: { current: PendingBeatLink | null } = {
    current: opts.deepLinkId ? { id: opts.deepLinkId } : null,
  }
  const queue: Array<(s: Snap) => Snap> = []
  const set = (fn: (s: Snap) => Snap) => queue.push(fn)
  const events: string[] = []
  let state: Snap = { beats: [], index: 0, tag: null, initialized: false }
  let prev: Snap | null = null
  let inFlight: Promise<void> | null = null
  const releases: Array<() => void> = []

  // loadFeed(…, 'replace'): one request at a time, the page replaces the feed at index 0
  const loadFeed = () => {
    if (inFlight) return inFlight
    events.push('load')
    inFlight = new Promise<void>(resolve => releases.push(resolve)).then(() => {
      set(s => ({ ...s, beats: opts.page, index: 0 }))
      inFlight = null
    })
    return inFlight
  }

  const restoreEffect = () => {
    if (!logic.claimRestore(guard)) return
    const raw = opts.storage.get(KEY)
    const saved = raw ? (JSON.parse(raw) as Saved) : null
    if (saved?.beats.length) {
      events.push('restore')
      set(s => ({ ...s, beats: saved.beats, index: saved.index, tag: saved.tag, initialized: true }))
      logic.noteRestoredTag(guard, saved.tag)
      return
    }
    void loadFeed().finally(() => set(s => ({ ...s, initialized: true })))
  }

  const pendingEffect = (s: Snap) => {
    const pending = takePendingBeatLink(s.initialized, pendingRef)
    if (!pending?.id) return
    const id = pending.id
    events.push(`open:${id}`)
    const existing = s.beats.findIndex(beat => beat.id === id)
    if (existing >= 0) {
      set(x => ({ ...x, index: existing }))
      return
    }
    // not in the feed: fetched by id, then injected (openBeat)
    void Promise.resolve().then(() => {
      const placement = placeOpenedBeat(s.beats, { id })
      logic.noteTagClearedByOpen(guard)
      set(x => ({ ...x, tag: null, beats: placeOpenedBeat(x.beats, { id }).beats, index: placement.index }))
    })
  }

  const persistEffect = (s: Snap) => {
    if (!logic.shouldPersist(s.initialized)) return
    events.push(`persist:${s.beats.length}@${s.index}`)
    opts.storage.set(KEY, JSON.stringify({ beats: s.beats, index: s.index, tag: s.tag, savedAt: 1 }))
  }

  const tagEffect = (s: Snap) => {
    if (!logic.claimTagChange(guard, s.tag)) return
    void loadFeed()
  }

  const commit = () => {
    const s = state
    const p = prev
    const runEffects = () => {
      if (!p) restoreEffect()
      if (!p || p.initialized !== s.initialized || p.beats !== s.beats) pendingEffect(s)
      if (!p || p.beats !== s.beats || p.index !== s.index || p.tag !== s.tag || p.initialized !== s.initialized)
        persistEffect(s)
      if (!p || p.tag !== s.tag) tagEffect(s)
    }
    runEffects()
    if (!p && opts.strict) runEffects() // Strict Mode: mount → cleanup → mount
    prev = s
  }

  const flush = () => {
    while (queue.length > 0) {
      let next = state
      for (const update of queue.splice(0)) next = update(next)
      state = next
      commit()
    }
  }

  /** let every pending promise and state update land */
  const settle = async () => {
    for (let i = 0; i < 20; i++) {
      await Promise.resolve()
      flush()
    }
  }

  return {
    events,
    /** first render + commit (effects run), before any state update lands */
    commitFirst: () => commit(),
    flush,
    settle,
    /** let the network answer every feed request made so far */
    async releaseLoads() {
      for (const release of releases.splice(0)) release()
      await settle()
    },
    get state() {
      return state
    },
    current: () => state.beats[state.index]?.id,
  }
}

async function mountAndSettle(shell: ReturnType<typeof mountShell>) {
  shell.commitFirst()
  await shell.settle()
  await shell.releaseLoads()
  await shell.releaseLoads()
}

const savedSession = (beats: Beat[], index: number, tag: string | null = null) =>
  new Map([[KEY, JSON.stringify({ beats, index, tag, savedAt: Date.now() } satisfies Saved)]])

for (const strict of [true, false]) {
  const mode = strict ? 'Strict Mode (dev)' : 'production'

  test(`${mode}: deep link to a beat in the saved session wins over restore and load`, async () => {
    const saved = beatsOf('saved', 9)
    const storage = savedSession(saved, 2)
    const shell = mountShell({ storage, page: beatsOf('fresh', 9), strict, deepLinkId: 'saved-6' })
    await mountAndSettle(shell)
    assert.equal(shell.current(), 'saved-6')
    assert.deepEqual(shell.state.beats, saved, 'the restored session stays')
    assert.equal(shell.events.filter(e => e === 'load').length, 0, 'no fresh feed load')
    assert.equal(JSON.parse(storage.get(KEY)!).index, 6, 'saved index follows the deep link')
  })

  test(`${mode}: deep link to a beat outside the saved session is injected and stays`, async () => {
    const storage = savedSession(beatsOf('saved', 9), 2)
    const shell = mountShell({ storage, page: beatsOf('fresh', 9), strict, deepLinkId: 'older-60' })
    await mountAndSettle(shell)
    assert.equal(shell.current(), 'older-60')
    assert.equal(shell.state.index, 0)
    assert.equal(shell.state.beats[1].id, 'saved-0', 'the saved feed follows the opened beat')
  })

  test(`${mode}: reload without a deep link restores the saved beat and index`, async () => {
    const storage = savedSession(beatsOf('saved', 8), 1)
    const shell = mountShell({ storage, page: beatsOf('fresh', 8), strict })
    await mountAndSettle(shell)
    assert.equal(shell.current(), 'saved-1')
    assert.equal(JSON.parse(storage.get(KEY)!).index, 1)
    assert.equal(shell.events.filter(e => e === 'load').length, 0)
  })

  test(`${mode}: a restored tag session keeps its index (the tag state is not a tag change)`, async () => {
    const storage = savedSession(beatsOf('trap', 5), 3, 'trap')
    const shell = mountShell({ storage, page: beatsOf('fresh', 5), strict })
    await mountAndSettle(shell)
    assert.equal(shell.current(), 'trap-3')
    assert.equal(shell.state.tag, 'trap')
    assert.equal(shell.events.filter(e => e === 'load').length, 0)
  })

  test(`${mode}: deep link out of a restored tag session: clearing the tag does not reload over it`, async () => {
    const storage = savedSession(beatsOf('trap', 5), 3, 'trap')
    const shell = mountShell({ storage, page: beatsOf('fresh', 9), strict, deepLinkId: 'older-60' })
    await mountAndSettle(shell)
    assert.equal(shell.current(), 'older-60')
    assert.equal(shell.state.tag, null, 'the opened beat leaves the tag feed')
    assert.equal(shell.state.beats[1].id, 'trap-0', 'the restored beats follow the opened beat')
    assert.equal(shell.events.filter(e => e === 'load').length, 0, 'no fresh feed load')
    assert.equal(JSON.parse(storage.get(KEY)!).index, 0)
  })

  test(`${mode}: no saved session: one load, then the deep link applies on top of it`, async () => {
    const storage = new Map<string, string>()
    const shell = mountShell({ storage, page: beatsOf('fresh', 9), strict, deepLinkId: 'fresh-4' })
    shell.commitFirst()
    await shell.settle()
    assert.equal(shell.current(), undefined, 'nothing shown before the feed arrives')
    assert.ok(!shell.events.some(e => e.startsWith('open:')), 'deep link waits for the load')
    await shell.releaseLoads()
    await shell.releaseLoads()
    assert.equal(shell.current(), 'fresh-4')
    assert.equal(shell.events.filter(e => e === 'load').length, 1)
  })

  test(`${mode}: persist writes nothing before the feed is initialized`, async () => {
    const storage = savedSession(beatsOf('saved', 9), 2)
    const before = storage.get(KEY)
    const shell = mountShell({ storage, page: beatsOf('fresh', 9), strict })
    shell.commitFirst()
    assert.equal(storage.get(KEY), before, 'the saved session is untouched by the mount commit')
    assert.ok(!shell.events.some(e => e.startsWith('persist:')))
    await shell.settle()
    assert.ok(shell.events.includes('persist:9@2'), 'the restored session is what gets persisted')
  })

  test(`${mode}: restore's side effects run once per shell mount`, async () => {
    const storage = savedSession(beatsOf('saved', 9), 2)
    const shell = mountShell({ storage, page: beatsOf('fresh', 9), strict })
    await mountAndSettle(shell)
    assert.equal(shell.events.filter(e => e === 'restore').length, 1)
    const empty = mountShell({ storage: new Map(), page: beatsOf('fresh', 9), strict })
    await mountAndSettle(empty)
    assert.equal(empty.events.filter(e => e === 'load').length, 1)
  })
}

test('the model reproduces the pre-T02 bug in Strict Mode (old logic loses the deep link)', async () => {
  const storage = savedSession(beatsOf('saved', 9), 2)
  const shell = mountShell({
    storage,
    page: beatsOf('fresh', 9),
    strict: true,
    deepLinkId: 'saved-6',
    logic: legacyLogic,
  })
  await mountAndSettle(shell)
  // Same order as the browser trace: persist of the empty first render,
  // restore re-run finds nothing and loads, the feed lands after the deep link.
  assert.equal(shell.events[0], 'restore')
  assert.equal(shell.events[1], 'persist:0@0')
  assert.equal(shell.events[2], 'load')
  assert.equal(shell.current(), 'fresh-0', 'the deep-linked beat was replaced')
})

test('claimRestore is true once per guard; claimTagChange only on a real change', () => {
  const guard = createFeedMountGuard(null)
  assert.equal(claimRestore(guard), true)
  assert.equal(claimRestore(guard), false, 'Strict Mode re-run does not restore again')
  assert.equal(claimTagChange(guard, null), false, 'mount run: no change')
  assert.equal(claimTagChange(guard, null), false, 'mount re-run: no change')
  noteRestoredTag(guard, 'trap')
  assert.equal(claimTagChange(guard, 'trap'), false, 'restored tag is not a change')
  assert.equal(claimTagChange(guard, 'drill'), true)
  assert.equal(claimTagChange(guard, 'drill'), false)
  assert.equal(claimTagChange(guard, null), true, 'clearing the tag is a change')
  assert.equal(claimTagChange(guard, 'drill'), true)
  noteTagClearedByOpen(guard)
  assert.equal(claimTagChange(guard, null), false, 'openBeat clearing the tag is not a change')
  assert.equal(shouldPersistFeedSession(false), false)
  assert.equal(shouldPersistFeedSession(true), true)
})

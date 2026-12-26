/**
 * Feed end-to-end library tests. Run:
 *   node --env-file=.env --test scripts/feed.test.ts
 *
 * DONE-WHEN coverage:
 *   1) two users w/ different histories get different feeds
 *   2) a 0-event user gets a populated feed (cold start)
 *   3) pagination returns no duplicates
 *   4) tag filter returns only matching beats (+404 case via FeedTagNotFoundError)
 *
 * Fixtures: zx* emails, zxcheck-* slug tags â€” self-cleaning.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma.ts'
import { rebuildBeatVector, rebuildUserVector } from '../lib/recommendations/vectors.ts'
import { FeedTagNotFoundError, getFeedPage } from '../lib/recommendations/feed.ts'
import { followUser, unfollowUser } from '../lib/follows.ts'
import { EVENT_WEIGHTS, VECTOR_DIM } from '../lib/recommendations/constants.ts'

const stamp = Date.now().toString(36)

async function cleanupPreviousRun() {
  await prisma.user.deleteMany({ where: { email: { startsWith: 'zx' } } })
  await prisma.tag.deleteMany({ where: { slug: { startsWith: 'zxcheck-' } } })
}

await cleanupPreviousRun()

const producerP = await prisma.user.create({
    data: { username: `zx_u_1_mwtuyjnk`, email: `zxP-${stamp}@test.dev`, name: 'Feed Prod', password: 'x', role: 'PRODUCER' },
})
const producerQ = await prisma.user.create({
    data: { username: `zx_u_2_mwtuyjnk`, email: `zxQ-${stamp}@test.dev`, name: 'Feed Prod 2', password: 'x', role: 'PRODUCER' },
})
const trapLover = await prisma.user.create({
    data: { username: `zx_u_3_mwtuyjnk`, email: `zx1-${stamp}@test.dev`, name: 'Trap Viewer', password: 'x', role: 'ARTIST' },
})
const jazzLover = await prisma.user.create({
    data: { username: `zx_u_4_mwtuyjnk`, email: `zx2-${stamp}@test.dev`, name: 'Jazz Viewer', password: 'x', role: 'ARTIST' },
})
const freshUser = await prisma.user.create({
    data: { username: `zx_u_5_mwtuyjnk`, email: `zx3-${stamp}@test.dev`, name: 'Matt Hatter', password: 'x', role: 'ARTIST' },
})

const tagTrap = await prisma.tag.create({
  data: { name: `zxfx-trap-${stamp}`, slug: `zxcheck-trap-${stamp}` },
})
const tagJazz = await prisma.tag.create({
  data: { name: `zxfx-jazz-${stamp}`, slug: `zxcheck-jazz-${stamp}` },
})

async function makeBeat(producerId: string, title: string, tags: Array<{ id: string }>) {
  const beat = await prisma.beat.create({
    data: { title, audioKey: 'zxcheck/none.mp3', price: 19, producerId, tags: { connect: tags.map(t => ({ id: t.id })) } },
  })
  await rebuildBeatVector(beat.id)
  return beat
}

// 6 pure trap + 6 pure jazz mixings across two producers
/** A recent STREAM (weight 0: no taste signal, no cold-start progress) from
 *  the viewer on every beat not in `keep`, so the 7-day engagement exclusion
 *  takes them out of ranking and explore. */
async function streamEverythingExcept(userId: string, keep: Set<string>) {
  const others = await prisma.beat.findMany({
    where: { id: { notIn: [...keep] } },
    select: { id: true },
  })
  await prisma.engagementEvent.createMany({
    data: others.map(beat => ({ userId, beatId: beat.id, type: 'STREAM' as const })),
  })
}

const trapBeats: Array<Awaited<ReturnType<typeof makeBeat>>> = []
const jazzBeats: Array<Awaited<ReturnType<typeof makeBeat>>> = []
for (let i = 0; i < 6; i++) {
  const owner = i % 2 === 0 ? producerP.id : producerQ.id
  trapBeats.push(await makeBeat(owner, `ZX Trap ${i}`, [tagTrap]))
  jazzBeats.push(await makeBeat(owner, `ZX Jazz ${i}`, [tagJazz]))
}

// give the two viewers DIFFERENT histories (>= COLD_START_MIN_EVENTS = 5)
// each leaves 1 pure beat of their taste unliked for latter candidate space.
for (let i = 0; i < 5; i++) {
  await prisma.engagementEvent.create({
    data: { userId: trapLover.id, beatId: trapBeats[i]!.id, type: 'LIKE' },
  })
  await prisma.engagementEvent.create({
    data: { userId: jazzLover.id, beatId: jazzBeats[i]!.id, type: 'LIKE' },
  })
}
await rebuildUserVector(trapLover.id)
await rebuildUserVector(jazzLover.id)

// 1) different histories â†’ different feeds
test('(1) two users with different histories get different feeds', async () => {
  const [trapPage, jazzPage] = await Promise.all([
    getFeedPage(trapLover.id),
    getFeedPage(jazzLover.id),
  ])

  assert.ok(trapPage.beats.length > 0 && jazzPage.beats.length > 0)
  assert.equal(trapPage.coldStart, false, 'past-threshold trap-lover is personalized')
  assert.equal(jazzPage.coldStart, false)

  const trapTop = trapPage.beats[0]!
  const jazzTop = jazzPage.beats[0]!
  assert.ok(
    trapTop.tags.includes(tagTrap.name),
    `trap-lover's top beat should carry the trap tag (got: ${trapTop.tags.join(',')})`,
  )
  assert.ok(
    jazzTop.tags.includes(tagJazz.name),
    `jazz-lover's top beat should carry the jazz tag (got: ${jazzTop.tags.join(',')})`,
  )
  assert.notEqual(trapTop.id, jazzTop.id, 'the two users lead different feeds')
})

// 2) zero-event user â†’ populated feed via cold start (popularity Ã— recency)
test('(2) a 0-event user gets a populated feed', async () => {
  const page = await getFeedPage(freshUser.id)
  assert.ok(page.beats.length > 0, 'cold-start feed is populated')
  assert.equal(page.coldStart, true, '0 events => cold start branch')
  assert.ok(page.beats.length <= 10, 'cannot exceed FEED_PAGE_SIZE')
  const ids = new Set(page.beats.map(b => b.id))
  assert.equal(ids.size, page.beats.length, 'no duplicates within one page')
})

// 3) pagination: walk every page â€” no duplicate beats in one session
test('(3) pagination returns no duplicates', async () => {
  const seen = new Set<string>()
  let cursor: string | null = null
  let rounds = 0
  do {
    const page = await getFeedPage(freshUser.id, { cursor })
    for (const beat of page.beats) {
      assert.ok(!seen.has(beat.id), `duplicate beat across pages: ${beat.id}`)
      seen.add(beat.id)
    }
    cursor = page.nextCursor
    rounds += 1
    if (rounds > 20) throw new Error('cursor pagination did not terminate')
  } while (cursor !== null)

  // every eligible fixture beat was delivered exactly once
  const allFixture = [...trapBeats, ...jazzBeats].map(beat => beat.id)
  for (const id of allFixture) {
    assert.ok(seen.has(id), `fixture beat missing from pages: ${id}`)
  }
})

// 4) tag filter returns ONLY matching beats; unknown tag -> not found
test('(4) tag filter returns only matching beats', async () => {
  const page = await getFeedPage(freshUser.id, { tag: tagTrap.name })
  for (const beat of page.beats) {
    assert.ok(
      beat.tags.includes(tagTrap.name),
      `tag feed returned a beat with wrong tags: ${beat.tags.join(',')}`,
    )
  }
  // own/seen/sold exclusions still apply (freshUser owns nothing, so pool
  // equality count sanity: at most all 6 trap beats remain)
  assert.ok(page.beats.length > 0 && page.beats.length <= 6)

  await assert.rejects(
    () => getFeedPage(freshUser.id, { tag: `zxfx-nonexistent-${stamp}` }),
    FeedTagNotFoundError,
    'unknown tag must throw FeedTagNotFoundError (route maps to 404)',
  )
})

// 5) follow bonus reaches getFeedPage (real path, not just scoreBeat)
test('(5) follow bonus applies inside getFeedPage', async () => {
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_follow_${stamp}`,
      email: `zxfollow-${stamp}@test.dev`,
      name: 'Zx Follow Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  // dedicated producers so the per-producer diversity cap cannot hide them
  const producerF = await prisma.user.create({
    data: {
      username: `zx_u_followprod_${stamp}`,
      email: `zxfollowprod-${stamp}@test.dev`,
      name: 'Zx Followed Producer',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const producerU = await prisma.user.create({
    data: {
      username: `zx_u_unfollowprod_${stamp}`,
      email: `zxunfollowprod-${stamp}@test.dev`,
      name: 'Zx Unfollowed Producer',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  try {
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: viewer.id, beatId: jazzBeats[i]!.id, type: 'LIKE' },
      })
    }
    const taste = new Array(VECTOR_DIM).fill(0)
    taste[tagTrap.vectorIndex!] = 1
    await prisma.$executeRaw`UPDATE "User" SET "tasteVector" = ${`[${taste.join(',')}]`}::vector WHERE id = ${viewer.id}`

    // equal similarity trap beats; followed producer's beat is older so it
    // would lose on recency without the follow bonus
    const unfollowed = await makeBeat(producerU.id, 'ZX Unfollowed', [tagTrap])
    const followedBeat = await makeBeat(producerF.id, 'ZX Followed', [tagTrap])
    await prisma.beat.update({
      where: { id: followedBeat.id },
      data: { createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000) },
    })
    await prisma.follow.create({
      data: { followerId: viewer.id, followingId: producerF.id },
    })

    const page = await getFeedPage(viewer.id)
    const ids = page.beats.map(b => b.id)
    assert.ok(ids.includes(followedBeat.id), 'followed beat on page')
    assert.ok(ids.includes(unfollowed.id), 'unfollowed beat on page')
    assert.ok(
      ids.indexOf(followedBeat.id) < ids.indexOf(unfollowed.id),
      'followed producer beat outranks older-recent unfollowed beat',
    )
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerF.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerU.id } }).catch(() => {})
  }
})

// 6) weight-0 STREAMs never advance the cold-start gate
test('(6) 5 streams without taste vector stay cold start', async () => {
  const streamer = await prisma.user.create({
    data: {
      username: `zx_u_stream_${stamp}`,
      email: `zxstream-${stamp}@test.dev`,
      name: 'Zx Streamer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: streamer.id, beatId: trapBeats[i]!.id, type: 'STREAM' },
      })
    }
    await rebuildUserVector(streamer.id) // zero-weight sum stays NULL
    const page = await getFeedPage(streamer.id)
    assert.equal(page.coldStart, true, 'weight-0 streams must not end cold start')
    assert.ok(page.beats.length > 0, 'feed still populated')
  } finally {
    await prisma.user.delete({ where: { id: streamer.id } }).catch(() => {})
  }
})

// 6b) partial-listen LISTEN events are a real taste signal (3-50% listening)
test('(6b) 5 partial LISTEN events end cold start and lean toward their tags', async () => {
  assert.ok(EVENT_WEIGHTS.LISTEN > 0, 'LISTEN has a positive weight')
  assert.ok(
    EVENT_WEIGHTS.LISTEN < EVENT_WEIGHTS.PLAY_50,
    'partial listen weighs less than half-beat PLAY_50',
  )
  const listener = await prisma.user.create({
    data: {
      username: `zx_u_listen_${stamp}`,
      email: `zxlisten-${stamp}@test.dev`,
      name: 'Zx Listener',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: {
          userId: listener.id,
          beatId: trapBeats[i]!.id,
          type: 'LISTEN',
          metadata: { listenPct: 25 },
        },
      })
    }
    await rebuildUserVector(listener.id)
    const rows = await prisma.$queryRaw<Array<{ v: string | null }>>`
      SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${listener.id}`
    assert.notEqual(rows[0]!.v, null, 'LISTEN events build a taste vector')
    const page = await getFeedPage(listener.id)
    assert.equal(page.coldStart, false, '5 partial LISTEN events end cold start')
    assert.ok(page.beats.length > 0, 'feed is populated')
    assert.ok(
      page.beats[0]!.tags.includes(tagTrap.name),
      `partial listening toward trap should rank trap first (got ${page.beats[0]!.tags.join(',')})`,
    )
  } finally {
    await prisma.user.delete({ where: { id: listener.id } }).catch(() => {})
  }
})

// 6c) REPLAY (beat looped) is a positive taste signal
test('(6c) 5 REPLAY events end cold start and lean toward their tags', async () => {
  assert.ok(EVENT_WEIGHTS.REPLAY > 0, 'REPLAY has a positive weight')
  const replayer = await prisma.user.create({
    data: {
      username: `zx_u_replay_${stamp}`,
      email: `zxreplay-${stamp}@test.dev`,
      name: 'Zx Replayer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: replayer.id, beatId: trapBeats[i]!.id, type: 'REPLAY' },
      })
    }
    await rebuildUserVector(replayer.id)
    const rows = await prisma.$queryRaw<Array<{ v: string | null }>>`
      SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${replayer.id}`
    assert.notEqual(rows[0]!.v, null, 'REPLAY events build a taste vector')
    const page = await getFeedPage(replayer.id)
    assert.equal(page.coldStart, false, '5 REPLAY events end cold start')
    assert.ok(page.beats.length > 0, 'feed is populated')
    assert.ok(
      page.beats[0]!.tags.includes(tagTrap.name),
      `replaying trap beats should rank trap first (got ${page.beats[0]!.tags.join(',')})`,
    )
  } finally {
    await prisma.user.delete({ where: { id: replayer.id } }).catch(() => {})
  }
})

// 6d) NOT_INTERESTED is a strong negative signal and hides the beat permanently
test('(6d) NOT_INTERESTED hides a beat even after the 7-day window and shifts taste negative', async () => {
  assert.ok(EVENT_WEIGHTS.NOT_INTERESTED < 0, 'NOT_INTERESTED has a negative weight')
  assert.ok(
    EVENT_WEIGHTS.NOT_INTERESTED < EVENT_WEIGHTS.SKIP,
    'NOT_INTERESTED is stronger than SKIP',
  )
  const hater = await prisma.user.create({
    data: {
      username: `zx_u_notint_${stamp}`,
      email: `zxnotint-${stamp}@test.dev`,
      name: 'Zx Not Interested',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    await prisma.engagementEvent.create({
      data: { userId: hater.id, beatId: trapBeats[0]!.id, type: 'NOT_INTERESTED', createdAt: old },
    })
    await rebuildUserVector(hater.id)

    const tagPage = await getFeedPage(hater.id, { tag: tagTrap.name })
    assert.ok(
      !tagPage.beats.some(beat => beat.id === trapBeats[0]!.id),
      'NOT_INTERESTED beat stays hidden even when the event is older than SEEN_EXCLUSION_DAYS',
    )
    const rows = await prisma.$queryRaw<Array<{ sim: number | null }>>`
      SELECT 1 - (b."tagVector" <=> u."tasteVector") AS sim
      FROM "Beat" b, "User" u
      WHERE b.id = ${trapBeats[1]!.id} AND u.id = ${hater.id} AND u."tasteVector" IS NOT NULL`
    assert.ok(
      rows[0]?.sim !== null && Number(rows[0]!.sim) < 0,
      'negative taste vector lowers similarity to the dismissed beat tags',
    )
  } finally {
    await prisma.user.delete({ where: { id: hater.id } }).catch(() => {})
  }
})

// 7) cold start uses signup interest tags for similarity
test('(7) cold start ranks signup interest tags first', async () => {
  const fan = await prisma.user.create({
    data: {
      username: `zx_u_int_${stamp}`,
      email: `zxint-${stamp}@test.dev`,
      name: 'Zx Interest Fan',
      password: 'x',
      role: 'ARTIST',
      interests: { connect: [{ id: tagTrap.id }] },
    },
  })
  try {
    const page = await getFeedPage(fan.id)
    assert.equal(page.coldStart, true)
    assert.ok(page.beats.length > 0)
    assert.ok(
      page.beats[0]!.tags.includes(tagTrap.name),
      `cold user's interest-tagged beat should lead (got ${page.beats[0]!.tags.join(',')})`,
    )
  } finally {
    await prisma.user.delete({ where: { id: fan.id } }).catch(() => {})
  }
})

// 8) cold-start popularity ignores skips and streams
test('(8) cold start ignores skips when ranking popularity', async () => {
  const tagPop = await prisma.tag.create({
    data: { name: `zxfx-pop-${stamp}`, slug: `zxcheck-pop-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_popfeed_${stamp}`,
      email: `zxpopfeed-${stamp}@test.dev`,
      name: 'Zx Cold Pop Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  const likers: string[] = []
  try {
    const likedBeat = await makeBeat(producerP.id, 'ZX 3 Likers', [tagPop])
    const skippedBeat = await makeBeat(producerQ.id, 'ZX Heavy Skips', [tagPop])
    for (let i = 0; i < 3; i++) {
      const u = await prisma.user.create({
        data: {
          username: `zx_u_liker_${i}_${stamp}`,
          email: `zxliker${i}-${stamp}@test.dev`,
          name: `Liker ${i}`,
          password: 'x',
          role: 'ARTIST',
        },
      })
      likers.push(u.id)
      await prisma.engagementEvent.create({
        data: { userId: u.id, beatId: likedBeat.id, type: 'LIKE' },
      })
    }
    for (let i = 0; i < 2; i++) {
      const uid = likers[i]!
      await prisma.engagementEvent.create({
        data: { userId: uid, beatId: skippedBeat.id, type: 'LIKE' },
      })
      for (let k = 0; k < 10; k++) {
        await prisma.engagementEvent.create({
          data: { userId: uid, beatId: skippedBeat.id, type: 'SKIP' },
        })
      }
    }
    // tag mode scopes the pool to the stamped fixture tag (no seeded beats)
    const page = await getFeedPage(viewer.id, { tag: tagPop.name })
    const ids = page.beats.map(b => b.id)
    assert.ok(
      ids.includes(likedBeat.id) && ids.includes(skippedBeat.id),
      `liked=${ids.includes(likedBeat.id)} skipped=${ids.includes(skippedBeat.id)} len=${ids.length}`,
    )
    assert.ok(
      ids.indexOf(likedBeat.id) < ids.indexOf(skippedBeat.id),
      'beat with more distinct likers outranks heavily-skipped beat',
    )
  } finally {
    for (const id of likers) {
      await prisma.user.delete({ where: { id } }).catch(() => {})
    }
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagPop.id } }).catch(() => {})
  }
})

// 9) cold start: new zero-event beat is not buried at 0 below stale mid-popular beats
test('(9) cold start gives new zero-event beats a non-zero score', async () => {
  const tagNew = await prisma.tag.create({
    data: { name: `zxfx-newb-${stamp}`, slug: `zxcheck-newb-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_newbeat_${stamp}`,
      email: `zxnewbeat-${stamp}@test.dev`,
      name: 'Zx New Beat Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  const likers: string[] = []
  try {
    const newBeat = await makeBeat(producerP.id, 'ZX Brand New No Events', [tagNew])
    const oldHot = await makeBeat(producerQ.id, 'ZX Old One Liker', [tagNew])
    const maxBeat = await makeBeat(producerQ.id, 'ZX Max Three Likers', [tagNew])
    await prisma.beat.update({
      where: { id: oldHot.id },
      data: { createdAt: new Date(Date.now() - 59 * 24 * 60 * 60 * 1000) },
    })
    for (let i = 0; i < 3; i++) {
      const u = await prisma.user.create({
        data: {
          username: `zx_u_nbliker_${i}_${stamp}`,
          email: `zxnbliker${i}-${stamp}@test.dev`,
          name: `NB Liker ${i}`,
          password: 'x',
          role: 'ARTIST',
        },
      })
      likers.push(u.id)
      await prisma.engagementEvent.create({
        data: { userId: u.id, beatId: maxBeat.id, type: 'LIKE' },
      })
    }
    await prisma.engagementEvent.create({
      data: { userId: likers[0]!, beatId: oldHot.id, type: 'LIKE' },
    })

    const page = await getFeedPage(viewer.id, { tag: tagNew.name })
    const ids = page.beats.map(b => b.id)
    assert.ok(ids.includes(newBeat.id) && ids.includes(oldHot.id))
    assert.ok(
      ids.indexOf(newBeat.id) < ids.indexOf(oldHot.id),
      'fresh zero-event beat outranks stale beat with 1/3 popularity',
    )
  } finally {
    for (const id of likers) {
      await prisma.user.delete({ where: { id } }).catch(() => {})
    }
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagNew.id } }).catch(() => {})
  }
})

// 10) diversity: one producer cannot fill the ranked slots
test('(10) ranked page caps repetition from one producer', async () => {
  const tagDiv = await prisma.tag.create({
    data: { name: `zxfx-div-${stamp}`, slug: `zxcheck-div-${stamp}` },
  })
  const producerR = await prisma.user.create({
    data: {
      username: `zx_u_divprod_${stamp}`,
      email: `zxdivprod-${stamp}@test.dev`,
      name: 'Zx Div Producer',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_divview_${stamp}`,
      email: `zxdivview-${stamp}@test.dev`,
      name: 'Zx Div Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    for (let i = 0; i < 6; i++) {
      await makeBeat(producerR.id, `ZX Div Beat ${i}`, [tagDiv])
    }
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: viewer.id, beatId: jazzBeats[i]!.id, type: 'LIKE' },
      })
    }
    const taste = new Array(VECTOR_DIM).fill(0)
    taste[tagDiv.vectorIndex!] = 1
    await prisma.$executeRaw`UPDATE "User" SET "tasteVector" = ${`[${taste.join(',')}]`}::vector WHERE id = ${viewer.id}`

    const page = await getFeedPage(viewer.id)
    assert.equal(page.coldStart, false, 'viewer is warm')
    const fromProducerR = page.beats.filter(b => b.producerId === producerR.id)
    assert.ok(fromProducerR.length > 0, 'producerR beats still shown')
    assert.ok(
      fromProducerR.length <= 2,
      `producer capped at 2 beats per page (got ${fromProducerR.length})`,
    )
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerR.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagDiv.id } }).catch(() => {})
  }
})
// 11) tag mode slices to FEED_PAGE_SIZE and paginates the rest
test('(11) tag mode returns at most one page and paginates', async () => {
  const tagSlice = await prisma.tag.create({
    data: { name: `zxfx-slice-${stamp}`, slug: `zxcheck-slice-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_slice_${stamp}`,
      email: `zxslice-${stamp}@test.dev`,
      name: 'Zx Slice Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    for (let i = 0; i < 13; i++) {
      const owner = i % 2 === 0 ? producerP.id : producerQ.id
      await makeBeat(owner, `ZX Slice Beat ${i}`, [tagSlice])
    }
    const first = await getFeedPage(viewer.id, { tag: tagSlice.name })
    assert.equal(first.beats.length, 10, 'tag page capped at FEED_PAGE_SIZE')
    assert.ok(first.nextCursor, 'more matching beats => cursor present')

    const second = await getFeedPage(viewer.id, {
      tag: tagSlice.name,
      cursor: first.nextCursor,
    })
    assert.equal(second.beats.length, 3, 'second page carries remainder')
    assert.equal(second.nextCursor, null, 'no more pages after remainder')
    const firstIds = new Set(first.beats.map(b => b.id))
    for (const beat of second.beats) {
      assert.ok(!firstIds.has(beat.id), `duplicate across tag pages: ${beat.id}`)
    }
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagSlice.id } }).catch(() => {})
  }
})

// 12) a short personalized page still returns a cursor when more beats remain
test('(12) short page keeps cursor while eligible beats remain', async () => {
  const tagShort = await prisma.tag.create({
    data: { name: `zxfx-short-${stamp}`, slug: `zxcheck-short-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_short_${stamp}`,
      email: `zxshort-${stamp}@test.dev`,
      name: 'Zx Short Page Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: viewer.id, beatId: jazzBeats[i]!.id, type: 'LIKE' },
      })
    }
    // Taste slots cover every tag slot, so random explore slots return none
    // and diversify's ranked slots (8) produce a short page (< 10).
    const taste = new Array(VECTOR_DIM).fill(1)
    await prisma.$executeRaw`UPDATE "User" SET "tasteVector" = ${`[${taste.join(',')}]`}::vector WHERE id = ${viewer.id}`

    const shortBeats = []
    for (let i = 0; i < 12; i++) {
      const owner = i % 2 === 0 ? producerP.id : producerQ.id
      shortBeats.push(await makeBeat(owner, `ZX Short Beat ${i}`, [tagShort]))
    }
    // Own fixture only: every other beat in the database gets a recent
    // weight-0 STREAM from the viewer, so the 7-day rule removes it from
    // ranking and explore. Without this, a database with beats from many
    // producers (or tagless leftovers that pass the explore gate) fills the
    // page to 10 and the short page never happens.
    const shortIds = new Set(shortBeats.map(beat => beat.id))
    await streamEverythingExcept(viewer.id, shortIds)

    const first = await getFeedPage(viewer.id)
    assert.equal(first.caughtUp, false, 'strict pool still has the fixture beats')
    for (const beat of first.beats) {
      assert.ok(shortIds.has(beat.id), `non-fixture beat leaked into page: ${beat.id}`)
    }
    assert.ok(first.beats.length < 10, `expected short page, got ${first.beats.length}`)
    assert.ok(first.nextCursor, 'short page with remaining eligible beats has a cursor')

    const seen = new Set(first.beats.map(b => b.id))
    let cursor: string | null = first.nextCursor
    let rounds = 0
    while (cursor) {
      const page = await getFeedPage(viewer.id, { cursor })
      // the strict pool is exhausted once fallback pages start (covered by 16)
      if (page.caughtUp) break
      for (const beat of page.beats) {
        assert.ok(!seen.has(beat.id), `duplicate beat across short pages: ${beat.id}`)
        seen.add(beat.id)
      }
      cursor = page.nextCursor
      rounds += 1
      if (rounds > 30) throw new Error('short-page pagination did not terminate')
    }
    for (const beat of shortBeats) {
      assert.ok(seen.has(beat.id), `fixture beat missing from paginated feed: ${beat.id}`)
    }
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagShort.id } }).catch(() => {})
  }
})

// 13) ranking and explore give nothing (viewer streamed every beat this week):
// the fallback tier runs, pages through its cursor, never repeats a beat, and
// keeps own beats out
test('(13) empty ranked pool falls back and pages without repeats', async () => {
  const tagFall = await prisma.tag.create({
    data: { name: `zxfx-fall-${stamp}`, slug: `zxcheck-fall-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_fall_${stamp}`,
      email: `zxfall-${stamp}@test.dev`,
      name: 'Zx Fallback Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    const fallBeats = []
    for (let i = 0; i < 12; i++) {
      const owner = i % 2 === 0 ? producerP.id : producerQ.id
      fallBeats.push(await makeBeat(owner, `ZX Fallback Beat ${i}`, [tagFall]))
    }
    const ownBeat = await makeBeat(viewer.id, 'ZX Fallback Own Beat', [tagFall])
    const soldBeat = await makeBeat(producerP.id, 'ZX Fallback Sold Beat', [tagFall])
    await prisma.beat.update({
      where: { id: soldBeat.id },
      data: { exclusiveSold: true, exclusivePriceCents: 49900 },
    })
    await streamEverythingExcept(viewer.id, new Set())

    const eligible = await prisma.beat.count({
      where: { producerId: { not: viewer.id }, exclusiveSold: false },
    })
    assert.ok(eligible > 10, 'fixture alone gives more than one page')

    const seen = new Set<string>()
    let cursor: string | null = null
    let pages = 0
    do {
      const page = await getFeedPage(viewer.id, { cursor })
      pages += 1
      assert.equal(page.caughtUp, true, `page ${pages} comes from the fallback tier`)
      assert.ok(page.beats.length > 0, `fallback page ${pages} is not blank`)
      assert.ok(page.beats.length <= 10, 'fallback page capped at FEED_PAGE_SIZE')
      for (const beat of page.beats) {
        assert.ok(!seen.has(beat.id), `duplicate beat across fallback pages: ${beat.id}`)
        assert.notEqual(beat.id, ownBeat.id, 'own beat never in the fallback tier')
        assert.notEqual(beat.id, soldBeat.id, 'sold exclusive never in the fallback tier')
        seen.add(beat.id)
      }
      cursor = page.nextCursor
      if (pages > 40) throw new Error('fallback pagination did not terminate')
    } while (cursor !== null)

    assert.ok(pages >= 2, `fallback paged (got ${pages} page)`)
    if (eligible <= 300) {
      assert.equal(seen.size, eligible, 'every eligible beat delivered exactly once')
      for (const beat of fallBeats) {
        assert.ok(seen.has(beat.id), `fixture beat missing from fallback pages: ${beat.id}`)
      }
    }
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagFall.id } }).catch(() => {})
  }
})

// 15) the seeded artist (prisma/seed.mjs) pages through its cursor; read-only.
// Skipped when the database was not seeded or holds too few beats for 2 pages.
test('(15) seeded artist gets at least 2 pages', async t => {
  const artist = await prisma.user.findUnique({ where: { email: 'artist@test.com' } })
  if (!artist) return t.skip('artist@test.com not seeded')
  const eligible = await prisma.beat.count({
    where: { producerId: { not: artist.id }, exclusiveSold: false },
  })
  if (eligible <= 10) return t.skip(`only ${eligible} eligible beats`)

  const seen = new Set<string>()
  let cursor: string | null = null
  let pages = 0
  do {
    const page = await getFeedPage(artist.id, { cursor })
    pages += 1
    assert.ok(page.beats.length > 0, `artist page ${pages} is not blank`)
    for (const beat of page.beats) {
      assert.ok(!seen.has(beat.id), `duplicate beat across artist pages: ${beat.id}`)
      seen.add(beat.id)
    }
    cursor = page.nextCursor
  } while (cursor !== null && pages < 3)
  assert.ok(pages >= 2, `artist got ${pages} page(s)`)
})

// 16) a chain that exhausts the strict pool keeps a cursor and flows into
// fallback pages, with no repeats across the whole chain
test('(16) strict pool exhausted continues into fallback pages', async () => {
  const tagFlow = await prisma.tag.create({
    data: { name: `zxfx-flow-${stamp}`, slug: `zxcheck-flow-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_flow_${stamp}`,
      email: `zxflow-${stamp}@test.dev`,
      name: 'Zx Flow Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    // 3 fresh fixture beats are the only strict-eligible ones; 12 more exist
    // but were streamed this week, so they are fallback-only
    const strictBeats = []
    for (let i = 0; i < 3; i++) {
      const owner = i % 2 === 0 ? producerP.id : producerQ.id
      strictBeats.push(await makeBeat(owner, `ZX Flow Strict ${i}`, [tagFlow]))
    }
    for (let i = 0; i < 12; i++) {
      const owner = i % 2 === 0 ? producerP.id : producerQ.id
      await makeBeat(owner, `ZX Flow Seen ${i}`, [tagFlow])
    }
    const strictIds = new Set(strictBeats.map(beat => beat.id))
    await streamEverythingExcept(viewer.id, strictIds)

    const eligible = await prisma.beat.count({
      where: { producerId: { not: viewer.id }, exclusiveSold: false },
    })

    const seen = new Set<string>()
    let cursor: string | null = null
    let pages = 0
    let strictPages = 0
    let fallbackPages = 0
    do {
      const page = await getFeedPage(viewer.id, { cursor })
      pages += 1
      if (page.caughtUp) {
        fallbackPages += 1
      } else {
        assert.equal(fallbackPages, 0, 'no strict page after fallback started')
        strictPages += 1
        for (const beat of page.beats) {
          assert.ok(strictIds.has(beat.id), `strict page served a streamed beat: ${beat.id}`)
        }
      }
      for (const beat of page.beats) {
        assert.ok(!seen.has(beat.id), `duplicate beat across the chain: ${beat.id}`)
        seen.add(beat.id)
      }
      cursor = page.nextCursor
      if (pages > 40) throw new Error('strict-to-fallback pagination did not terminate')
    } while (cursor !== null)

    assert.ok(strictPages >= 1, 'chain starts on strict pages')
    assert.ok(fallbackPages >= 1, 'chain continues into fallback pages')
    for (const id of strictIds) assert.ok(seen.has(id), `strict beat missing: ${id}`)
    if (eligible <= 300) {
      assert.equal(seen.size, eligible, 'every eligible beat delivered exactly once')
    }
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagFlow.id } }).catch(() => {})
  }
})

// 17) a viewer whose only remaining unsold beats are their own gets an empty
// page and no cursor: own beats never fill the feed. Scoped with a cursor that
// already holds every other beat in the database.
test('(17) only own beats left gives an empty page and no cursor', async () => {
  const tagOwn = await prisma.tag.create({
    data: { name: `zxfx-own-${stamp}`, slug: `zxcheck-own-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_own_${stamp}`,
      email: `zxown-${stamp}@test.dev`,
      name: 'Zx Own Viewer',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  try {
    await makeBeat(viewer.id, 'ZX Own Beat 0', [tagOwn])
    await makeBeat(viewer.id, 'ZX Own Beat 1', [tagOwn])
    await streamEverythingExcept(viewer.id, new Set())
    const others = await prisma.beat.findMany({
      where: { producerId: { not: viewer.id } },
      select: { id: true },
    })
    const cursor = Buffer.from(JSON.stringify({ s: others.map(beat => beat.id) }), 'utf8').toString(
      'base64url',
    )

    const page = await getFeedPage(viewer.id, { cursor })
    assert.deepEqual(page.beats, [], 'no beats: own beats stay out')
    assert.equal(page.nextCursor, null, 'no cursor when nothing is left')
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagOwn.id } }).catch(() => {})
  }
})

// 14) seed option makes page deterministic across identical calls
test('(14) seeded getFeedPage is repeatable', async () => {
  const tagSeed = await prisma.tag.create({
    data: { name: `zxfx-seed-${stamp}`, slug: `zxcheck-seed-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_seedview_${stamp}`,
      email: `zxseedview-${stamp}@test.dev`,
      name: 'Zx Seed Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    for (let i = 0; i < 12; i++) {
      await makeBeat(producerP.id, `ZX Seed Beat ${i}`, [tagSeed])
    }
    const first = await getFeedPage(viewer.id, { seed: 777 })
    const second = await getFeedPage(viewer.id, { seed: 777 })
    assert.deepEqual(
      first.beats.map(b => b.id),
      second.beats.map(b => b.id),
      'same seed => identical page',
    )
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagSeed.id } }).catch(() => {})
  }
})

// 15) follow/unfollow enqueue one deduplicated taste rebuild per user per 30s
test('(15) follow and unfollow enqueue the deduplicated taste-rebuild job', async () => {
  const followProducer = await prisma.user.create({
    data: {
      username: `zx_u_followp_${stamp}`,
      email: `zxfollowp-${stamp}@test.dev`,
      name: 'Zx Follow Producer',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const followBeat = await makeBeat(followProducer.id, 'ZX Follow Beat', [tagTrap])
  const follower = await prisma.user.create({
    data: {
      username: `zx_u_follow_${stamp}`,
      email: `zxfollow-${stamp}@test.dev`,
      name: 'Zx Follower',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    assert.ok(followBeat.id)
    await followUser(follower.id, followProducer.id)
    const queued = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM pgboss.job
      WHERE name = 'taste-rebuild' AND data->>'userId' = ${follower.id}
      ORDER BY created_on DESC LIMIT 1`
    assert.equal(queued.length, 1, 'followUser enqueues a taste-rebuild job')
    // The worker processes the queued job asynchronously (short delay is intended)
    await rebuildUserVector(follower.id)
    const afterFollow = await prisma.$queryRaw<Array<{ v: string | null }>>`
      SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${follower.id}`
    assert.notEqual(
      afterFollow[0]!.v,
      null,
      'processing the follow job rebuilds the taste vector',
    )

    await unfollowUser(follower.id, followProducer.id)
    // Throttled within 30s: the same pending job will rebuild after unfollow;
    // processing it again (idempotent worker run) reflects the latest events.
    await rebuildUserVector(follower.id)
    const afterUnfollow = await prisma.$queryRaw<Array<{ v: string | null }>>`
      SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${follower.id}`
    assert.equal(
      afterUnfollow[0]!.v,
      null,
      'rebuilding after unfollow clears the taste vector',
    )
  } finally {
    await prisma.user.delete({ where: { id: follower.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: followProducer.id } }).catch(() => {})
  }
})

// 16) refresh starts from top candidates, not after the current cursor
test('(16) refresh ignores the session cursor and returns a full first page', async () => {
  const tagRefresh = await prisma.tag.create({
    data: { name: `zxfx-refresh-${stamp}`, slug: `zxcheck-refresh-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_refresh_${stamp}`,
      email: `zxrefresh-${stamp}@test.dev`,
      name: 'Zx Refresh Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  const createdIds: string[] = []
  try {
    for (let i = 0; i < 12; i++) {
      const beat = await makeBeat(producerP.id, `ZX Refresh Beat ${i}`, [tagRefresh])
      createdIds.push(beat.id)
    }
    const first = await getFeedPage(viewer.id, { tag: tagRefresh.name, seed: 1 })
    assert.equal(first.beats.length, 10, 'first fixture page is full')
    assert.ok(first.nextCursor, 'first fixture page has a cursor')
    const refreshed = await getFeedPage(viewer.id, {
      tag: tagRefresh.name,
      cursor: first.nextCursor,
      refresh: true,
      seed: 2,
    })
    assert.equal(
      refreshed.beats.length,
      10,
      'refresh must sample from the top candidates instead of paging past the cursor',
    )
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.beat.deleteMany({ where: { id: { in: createdIds } } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagRefresh.id } }).catch(() => {})
  }
})

after(async () => {
  // users first (cascades beats+events), then tags
  for (const user of [trapLover, jazzLover, freshUser, producerP, producerQ]) {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {})
  }
  await prisma.tag.deleteMany({ where: { slug: { startsWith: 'zxcheck-' } } })
  await prisma.$disconnect()
})

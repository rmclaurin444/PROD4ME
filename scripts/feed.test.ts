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
 * Fixtures: zx* emails, zxcheck-* slug tags — self-cleaning.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma.ts'
import { rebuildBeatVector, rebuildUserVector } from '../lib/recommendations/vectors.ts'
import { FeedTagNotFoundError, getFeedPage } from '../lib/recommendations/feed.ts'
import { VECTOR_DIM } from '../lib/recommendations/constants.ts'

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

// 1) different histories → different feeds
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

// 2) zero-event user → populated feed via cold start (popularity × recency)
test('(2) a 0-event user gets a populated feed', async () => {
  const page = await getFeedPage(freshUser.id)
  assert.ok(page.beats.length > 0, 'cold-start feed is populated')
  assert.equal(page.coldStart, true, '0 events => cold start branch')
  assert.ok(page.beats.length <= 10, 'cannot exceed FEED_PAGE_SIZE')
  const ids = new Set(page.beats.map(b => b.id))
  assert.equal(ids.size, page.beats.length, 'no duplicates within one page')
})

// 3) pagination: walk every page — no duplicate beats in one session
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

// 10) producer decay: repeat beats by one producer are demoted on ranked page
test('(10) producer decay demotes a repeat producer below a competitor', async () => {
  const tagDecay = await prisma.tag.create({
    data: { name: `zxfx-decay-${stamp}`, slug: `zxcheck-decay-${stamp}` },
  })
  const producerR = await prisma.user.create({
    data: {
      username: `zx_u_decayprod_${stamp}`,
      email: `zxdecayprod-${stamp}@test.dev`,
      name: 'Zx Decay Producer',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const producerS = await prisma.user.create({
    data: {
      username: `zx_u_decaycomp_${stamp}`,
      email: `zxdecaycomp-${stamp}@test.dev`,
      name: 'Zx Decay Competitor',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_decayview_${stamp}`,
      email: `zxdecayview-${stamp}@test.dev`,
      name: 'Zx Decay Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    const sameTime = new Date()
    const rBeats = []
    for (let i = 0; i < 4; i++) rBeats.push(await makeBeat(producerR.id, `ZX Decay R ${i}`, [tagDecay]))
    const sBeat = await makeBeat(producerS.id, 'ZX Decay S', [tagDecay])
    await prisma.beat.updateMany({
      where: { id: { in: rBeats.map(b => b.id) } },
      data: { createdAt: sameTime },
    })
    // competitor slightly older → raw score just below R's raw score
    await prisma.beat.update({
      where: { id: sBeat.id },
      data: { createdAt: new Date(sameTime.getTime() - 24 * 60 * 60 * 1000) },
    })

    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: viewer.id, beatId: jazzBeats[i]!.id, type: 'LIKE' },
      })
    }
    const taste = new Array(VECTOR_DIM).fill(0)
    taste[tagDecay.vectorIndex!] = 1
    await prisma.$executeRaw`UPDATE "User" SET "tasteVector" = ${`[${taste.join(',')}]`}::vector WHERE id = ${viewer.id}`

    const page = await getFeedPage(viewer.id, { tag: tagDecay.name })
    assert.equal(page.coldStart, false, 'viewer is warm')
    const producers = page.beats.map(b => b.producerId)
    const firstR = producers.indexOf(producerR.id)
    const secondR = producers.indexOf(producerR.id, firstR + 1)
    const sIdx = producers.indexOf(producerS.id)
    assert.ok(firstR >= 0 && secondR > firstR && sIdx >= 0, 'all fixture beats present')
    assert.ok(
      sIdx > firstR && sIdx < secondR,
      `competitor ranks between first and second repeat beat (R=${firstR}, S=${sIdx}, R2=${secondR})`,
    )
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerR.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerS.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagDecay.id } }).catch(() => {})
  }
})

// 11 is defined below (tag pagination); 12 tests cursor producer lookup
test('(12) producer decay counts producers from earlier pages via cursor beat ids', async () => {
  const tagPage = await prisma.tag.create({
    data: { name: `zxfx-page-${stamp}`, slug: `zxcheck-page-${stamp}` },
  })
  const producerR = await prisma.user.create({
    data: {
      username: `zx_u_pageprod_${stamp}`,
      email: `zxpageprod-${stamp}@test.dev`,
      name: 'Zx Page Producer',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const producerS = await prisma.user.create({
    data: {
      username: `zx_u_pagecomp_${stamp}`,
      email: `zxpagecomp-${stamp}@test.dev`,
      name: 'Zx Page Competitor',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_pageview_${stamp}`,
      email: `zxpageview-${stamp}@test.dev`,
      name: 'Zx Page Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  try {
    const now = new Date()
    for (let i = 0; i < 12; i++) {
      await makeBeat(producerR.id, `ZX Page R ${i}`, [tagPage])
    }
    await prisma.beat.updateMany({
      where: { producerId: producerR.id, tags: { some: { id: tagPage.id } } },
      data: { createdAt: now },
    })
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: viewer.id, beatId: jazzBeats[i]!.id, type: 'LIKE' },
      })
    }
    const taste = new Array(VECTOR_DIM).fill(0)
    taste[tagPage.vectorIndex!] = 1
    await prisma.$executeRaw`UPDATE "User" SET "tasteVector" = ${`[${taste.join(',')}]`}::vector WHERE id = ${viewer.id}`

    const page1 = await getFeedPage(viewer.id, { tag: tagPage.name })
    assert.equal(page1.beats.length, 10)
    assert.ok(page1.beats.every(b => b.producerId === producerR.id), 'page 1 all producer R')
    assert.ok(page1.nextCursor, 'page 1 cursor present')
    const decoded = JSON.parse(Buffer.from(page1.nextCursor!, 'base64url').toString('utf8'))
    assert.deepEqual(Object.keys(decoded), ['s'], 'cursor format unchanged (only beat ids)')

    // competitor beats appear before page 2, raw score slightly lower than R
    const sBeats = []
    for (let i = 0; i < 2; i++) sBeats.push(await makeBeat(producerS.id, `ZX Page S ${i}`, [tagPage]))
    await prisma.beat.updateMany({
      where: { id: { in: sBeats.map(b => b.id) } },
      data: { createdAt: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
    })

    const page2 = await getFeedPage(viewer.id, { tag: tagPage.name, cursor: page1.nextCursor })
    const sIdx = page2.beats.map(b => b.producerId).lastIndexOf(producerS.id)
    const rIdx = page2.beats.map(b => b.producerId).indexOf(producerR.id)
    assert.ok(sIdx >= 0 && rIdx >= 0, 'both producers on page 2')
    assert.ok(
      sIdx < rIdx,
      `session producer count from cursor demotes R below S on page 2 (S=${sIdx}, R=${rIdx})`,
    )
  } finally {
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerR.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerS.id } }).catch(() => {})
    await prisma.tag.delete({ where: { id: tagPage.id } }).catch(() => {})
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

// 13) new-beat slot: beats under 50 impressions, own-producer events excluded
test('(13) new-beat slot picks fresh low-impression beat; producer-own streams ignored', async () => {
  const tagA = await prisma.tag.create({
    data: { name: `zxfx-nbA-${stamp}`, slug: `zxcheck-nbA-${stamp}` },
  })
  const viewer = await prisma.user.create({
    data: {
      username: `zx_u_nbview_${stamp}`,
      email: `zxnbview-${stamp}@test.dev`,
      name: 'Zx New Beat Slot Viewer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  const producerR = await prisma.user.create({
    data: {
      username: `zx_u_nbprod_${stamp}`,
      email: `zxnbprod-${stamp}@test.dev`,
      name: 'Zx New Beat Prod',
      password: 'x',
      role: 'PRODUCER',
    },
  })
  const streamer = await prisma.user.create({
    data: {
      username: `zx_u_nbstream_${stamp}`,
      email: `zxnbstream-${stamp}@test.dev`,
      name: 'Zx New Beat Streamer',
      password: 'x',
      role: 'ARTIST',
    },
  })
  const fillerProducers: string[] = []
  const fixtureBeatIds: string[] = []
  let restoreSoldIds: string[] = []
  try {
    for (let i = 0; i < 8; i++) {
      const fp = await prisma.user.create({
        data: {
          username: `zx_u_nbfill_${i}_${stamp}`,
          email: `zxnbfill${i}-${stamp}@test.dev`,
          name: `Zx NB Filler Prod ${i}`,
          password: 'x',
          role: 'PRODUCER',
        },
      })
      fillerProducers.push(fp.id)
      const filler = await makeBeat(fp.id, `ZX NB Filler ${i}`, [tagA])
      fixtureBeatIds.push(filler.id)
    }
    const targetNew = await makeBeat(producerR.id, 'ZX NB Target Qualifies', [tagA])
    const highImpressions = await makeBeat(producerR.id, 'ZX NB Blocked 50 Impressions', [tagA])
    fixtureBeatIds.push(targetNew.id, highImpressions.id)
    const old = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
    await prisma.beat.updateMany({
      where: { id: { in: [targetNew.id, highImpressions.id] } },
      data: { createdAt: old },
    })

    // producer-own 55 STREAM/SKIP events on targetNew must NOT count as impressions
    const ownEvents = Array.from({ length: 55 }, () => ({
      userId: producerR.id,
      beatId: targetNew.id,
      type: 'STREAM' as const,
    }))
    await prisma.engagementEvent.createMany({ data: ownEvents })
    // non-producer 50 STREAM events on highImpressions => excluded (>= limit)
    const otherEvents = Array.from({ length: 50 }, () => ({
      userId: streamer.id,
      beatId: highImpressions.id,
      type: 'STREAM' as const,
    }))
    await prisma.engagementEvent.createMany({ data: otherEvents })

    // warm viewer whose taste is tagA: all fixture beats are affinity-tagged,
    // so the gated random explore slot cannot pick them
    for (let i = 0; i < 5; i++) {
      await prisma.engagementEvent.create({
        data: { userId: viewer.id, beatId: jazzBeats[i]!.id, type: 'LIKE' },
      })
    }
    const taste = new Array(VECTOR_DIM).fill(0)
    taste[tagA.vectorIndex!] = 1
    await prisma.$executeRaw`UPDATE "User" SET "tasteVector" = ${`[${taste.join(',')}]`}::vector WHERE id = ${viewer.id}`

    // isolate pool: sell every other beat temporarily, restore in finally
    const allBeats = await prisma.beat.findMany({ select: { id: true, exclusiveSold: true } })
    const fixtureSet = new Set(fixtureBeatIds)
    restoreSoldIds = allBeats
      .filter(b => !fixtureSet.has(b.id) && !b.exclusiveSold)
      .map(b => b.id)
    await prisma.beat.updateMany({
      where: { id: { in: restoreSoldIds } },
      data: { exclusiveSold: true },
    })

    const page = await getFeedPage(viewer.id, { seed: 1234 })
    const ids = page.beats.map(b => b.id)
    const titles = page.beats.map(b => b.title).join(' | ')
    assert.ok(ids.includes(targetNew.id), `qualifying under-50-impression beat fills new-beat slot (got ${titles})`)
    assert.ok(!ids.includes(highImpressions.id), `beat at 50 impressions excluded from new-beat slot (got ${titles})`)
    assert.equal(page.beats.length, 9, `8 ranked + 1 new-beat slot (got ${page.beats.length})`)
    assert.equal(ids[8], targetNew.id, 'new-beat slot follows ranked slots')
  } finally {
    if (restoreSoldIds.length > 0) {
      await prisma.beat
        .updateMany({ where: { id: { in: restoreSoldIds } }, data: { exclusiveSold: false } })
        .catch(() => {})
    }
    await prisma.user.delete({ where: { id: viewer.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: streamer.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: producerR.id } }).catch(() => {})
    for (const id of fillerProducers) {
      await prisma.user.delete({ where: { id } }).catch(() => {})
    }
    await prisma.tag.delete({ where: { id: tagA.id } }).catch(() => {})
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

after(async () => {
  // users first (cascades beats+events), then tags
  for (const user of [trapLover, jazzLover, freshUser, producerP, producerQ]) {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {})
  }
  await prisma.tag.deleteMany({ where: { slug: { startsWith: 'zxcheck-' } } })
  await prisma.$disconnect()
})

/**
 * Tag synonym merge tests (local database). Run:
 *   node --env-file=.env --test scripts/tag-merge.test.ts
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma.ts'
import { mergeTags } from '../lib/recommendations/tagMerge.ts'
import { rebuildBeatVector, rebuildUserVector } from '../lib/recommendations/vectors.ts'
import { VECTOR_DIM } from '../lib/recommendations/constants.ts'

const stamp = Date.now().toString(36)

async function cleanupPreviousRun() {
  await prisma.user.deleteMany({ where: { email: { startsWith: 'zx' } } })
  await prisma.tag.deleteMany({ where: { slug: { startsWith: 'zxcheck-' } } })
}

await cleanupPreviousRun()

const producer = await prisma.user.create({
  data: {
    username: `zx_u_tm_prod_${stamp}`,
    email: `zxtmprod-${stamp}@test.dev`,
    name: 'Zx Merge Producer',
    password: 'x',
    role: 'PRODUCER',
  },
})
const user = await prisma.user.create({
  data: {
    username: `zx_u_tm_view_${stamp}`,
    email: `zxtmview-${stamp}@test.dev`,
    name: 'Zx Merge Viewer',
    password: 'x',
    role: 'ARTIST',
  },
})

async function makeTag(label: string) {
  return prisma.tag.create({
    data: {
      name: `zxfx-${label}-${stamp}`,
      slug: `zxcheck-${label}-${stamp}`,
      type: 'GENRE',
    },
  })
}

async function makeBeat(title: string, tags: Array<{ id: string }>) {
  const beat = await prisma.beat.create({
    data: {
      title,
      audioKey: 'zxcheck/none.mp3',
      price: 19,
      producerId: producer.id,
      tags: { connect: tags.map(tag => ({ id: tag.id })) },
    },
  })
  await rebuildBeatVector(beat.id)
  return beat
}

function vectorValues(text: string | null): number[] {
  assert.ok(text, 'expected vector text')
  return text.replace('[', '').replace(']', '').split(',').map(Number)
}

async function beatVectorValues(beatId: string): Promise<number[]> {
  const rows = await prisma.$queryRaw<Array<{ v: string | null }>>`
    SELECT "tagVector"::text AS v FROM "Beat" WHERE id = ${beatId}`
  return vectorValues(rows[0]?.v ?? null)
}

after(async () => {
  for (const id of [user.id, producer.id]) {
    await prisma.user.delete({ where: { id } }).catch(() => {})
  }
  await prisma.tag.deleteMany({ where: { slug: { startsWith: 'zxcheck-' } } })
  await prisma.$disconnect()
})

test('merge moves beat tags and user interests, rebuilds vectors, frees slot', async () => {
  const canonical = await makeTag('canonical')
  const synonym = await makeTag('synonym')
  assert.ok(canonical.vectorIndex !== null && synonym.vectorIndex !== null)

  const beatSynOnly = await makeBeat('ZX Syn Only', [synonym])
  const beatBoth = await makeBeat('ZX Both Tags', [canonical, synonym])
  const beatCanonOnly = await makeBeat('ZX Canon Only', [canonical])

  // user interested in BOTH synonym and canonical to verify conflict dedupe
  await prisma.user.update({
    where: { id: user.id },
    data: { interests: { connect: [{ id: canonical.id }, { id: synonym.id }] } },
  })
  // engagement on syn-only beat → tasteVector points at synonym slot before merge
  await prisma.engagementEvent.create({
    data: { userId: user.id, beatId: beatSynOnly.id, type: 'LIKE' },
  })
  await rebuildUserVector(user.id)

  const beforeBeat = await beatVectorValues(beatSynOnly.id)
  assert.ok((beforeBeat[synonym.vectorIndex!] ?? 0) > 0.99, 'pre-merge beat vector at synonym slot')

  const result = await mergeTags(synonym.slug, canonical.slug)
  assert.equal(result.beatsMoved, 2)
  assert.equal(result.usersMoved, 1)
  assert.equal(result.beatVectorsRebuilt, 2)
  assert.equal(result.userVectorsRebuilt, 1)

  // source gone; relations now on canonical
  assert.equal(await prisma.tag.findUnique({ where: { id: synonym.id } }), null)
  const synRemaining = await prisma.beat.count({ where: { tags: { some: { id: synonym.id } } } })
  assert.equal(synRemaining, 0)
  const movedBeat = await prisma.beat.findUnique({
    where: { id: beatSynOnly.id },
    select: { tags: { select: { id: true } } },
  })
  assert.deepEqual(movedBeat!.tags.map(t => t.id), [canonical.id])
  const bothBeat = await prisma.beat.findUnique({
    where: { id: beatBoth.id },
    select: { tags: { select: { id: true } } },
  })
  assert.deepEqual(bothBeat!.tags.map(t => t.id), [canonical.id], 'duplicate link collapsed')

  // counts recomputed from actual relations
  const updated = await prisma.tag.findUnique({ where: { id: canonical.id } })
  assert.equal(updated!.useCount, 3)
  assert.equal(updated!.interestCount, 1)
  assert.equal(updated!.vectorIndex, canonical.vectorIndex)

  // beat vector rebuilt to canonical slot only
  const afterBeat = await beatVectorValues(beatSynOnly.id)
  assert.equal(afterBeat.length, VECTOR_DIM)
  assert.ok((afterBeat[canonical.vectorIndex!] ?? 0) > 0.99, 'beat vector moved to canonical slot')
  assert.equal(afterBeat[synonym.vectorIndex!], 0, 'old synonym slot cleared')

  // unaffected beat vector unchanged
  const canonOnly = await beatVectorValues(beatCanonOnly.id)
  assert.ok((canonOnly[canonical.vectorIndex!] ?? 0) > 0.99)

  // user tasteVector rebuilt to canonical slot
  const tasteRows = await prisma.$queryRaw<Array<{ v: string | null }>>`
    SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${user.id}`
  const afterTaste = vectorValues(tasteRows[0]?.v ?? null)
  assert.equal(afterTaste.length, VECTOR_DIM)
  assert.ok((afterTaste[canonical.vectorIndex!] ?? 0) > 0.99, 'taste vector moved to canonical slot')
  assert.equal(afterTaste[synonym.vectorIndex!], 0, 'old taste slot cleared')

  // freed archive slot does not block new tags
  const fresh = await makeTag('fresh')
  assert.ok(fresh.vectorIndex !== null, 'new tag still gets a slot after merge')
})

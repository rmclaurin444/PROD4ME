/**
 * One-time migration: move every existing file into Cloudflare R2 and make
 * sure every database row's file fields point at real R2 keys.
 *
 * Safe to re-run: objects already in R2 (and rows whose keys already resolve)
 * are skipped. It NEVER deletes files or columns — old files and legacy
 * fields stay until they are confirmed obsolete and removed by hand.
 *
 * What it does:
 *  1. Copies every object from the legacy local MinIO (docker volume, still
 *     the only place real files existed before R2) into the matching R2
 *     bucket, keeping the key — the dev-seed audio pool keys
 *     (`audio/dev-pool/…`) must survive unchanged for the dev tools.
 *  2. Walks the DB file fields (Beat.audioKey/artKey/artUrl, User.avatar/
 *     banner, Playlist.artKey). Key-shaped values are HeadObject-verified in
 *     R2 (and copied from MinIO if missing); legacy full-URL values get their
 *     object copied and the key filled in; non-key values (e.g. avatar
 *     initials like "MK") are reported and left alone.
 *  3. Prints a summary: migrated / skipped / failed.
 *
 * Run:  node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/migrate-to-r2.ts
 * The legacy MinIO connection can be overridden with LEGACY_MINIO_ENDPOINT,
 * LEGACY_MINIO_ACCESS_KEY, LEGACY_MINIO_SECRET_KEY.
 */
import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { PrismaClient } from '@prisma/client'

const BUCKET_AUDIO = process.env.R2_PRIVATE_BUCKET
const BUCKET_ARTWORK = process.env.R2_PUBLIC_BUCKET
if (!BUCKET_AUDIO || !BUCKET_ARTWORK) {
  console.error('R2_PRIVATE_BUCKET / R2_PUBLIC_BUCKET are not set')
  process.exit(1)
}
if (!process.env.R2_ENDPOINT || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
  console.error('R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY are not set')
  process.exit(1)
}

const r2 = new S3Client({
  region: process.env.R2_REGION || 'auto',
  endpoint: `https://${process.env.R2_ENDPOINT.replace(/^https?:\/\//, '')}`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true,
})

const legacyEndpoint = (process.env.LEGACY_MINIO_ENDPOINT ?? 'http://localhost:9000').replace(/\/+$/, '')
const legacy = new S3Client({
  region: 'us-east-1',
  endpoint: legacyEndpoint,
  credentials: {
    accessKeyId: process.env.LEGACY_MINIO_ACCESS_KEY ?? 'minioadmin',
    secretAccessKey: process.env.LEGACY_MINIO_SECRET_KEY ?? 'minioadmin',
  },
  forcePathStyle: true,
})

const LEGACY_BUCKETS = ['beat-audio', 'beat-artwork']
const R2_FOR_LEGACY: Record<string, string> = {
  'beat-audio': BUCKET_AUDIO,
  'beat-artwork': BUCKET_ARTWORK,
}

async function r2ObjectExists(bucket: string, key: string): Promise<boolean> {
  try {
    await r2.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return true
  } catch {
    return false
  }
}

async function copyLegacyObject(legacyBucket: string, key: string, r2Bucket: string): Promise<void> {
  const res = await legacy.send(new GetObjectCommand({ Bucket: legacyBucket, Key: key }))
  const bytes = await res.Body?.transformToByteArray()
  if (!bytes) throw new Error('empty object body')
  await r2.send(new PutObjectCommand({
    Bucket: r2Bucket,
    Key: key,
    Body: bytes,
    ContentType: res.ContentType,
  }))
}

const tally = { migrated: 0, skipped: 0, failed: 0 }

// ─── 1. copy every legacy object into R2 (same key) ───────────────────────────
console.log(`Legacy source: ${legacyEndpoint}`)
for (const legacyBucket of LEGACY_BUCKETS) {
  const r2Bucket = R2_FOR_LEGACY[legacyBucket]
  let keys: string[]
  try {
    const res = await legacy.send(new ListObjectsV2Command({ Bucket: legacyBucket }))
    keys = (res.Contents ?? []).map(obj => obj.Key!).filter(Boolean)
  } catch (error) {
    console.log(`- ${legacyBucket}: unreachable (${(error as Error).message}) — nothing to copy`)
    continue
  }
  for (const key of keys) {
    try {
      if (await r2ObjectExists(r2Bucket, key)) {
        tally.skipped++
        continue
      }
      await copyLegacyObject(legacyBucket, key, r2Bucket)
      console.log(`+ copied ${legacyBucket}/${key} → ${r2Bucket}/${key}`)
      tally.migrated++
    } catch (error) {
      console.error(`! failed ${legacyBucket}/${key}:`, (error as Error).message)
      tally.failed++
    }
  }
}

// ─── 2. verify / repair DB file fields ────────────────────────────────────────
const prisma = new PrismaClient()

/** A key-shaped value: `prefix/{userId}/{uuid}.{ext}` as minted by buildKey. */
function looksLikeKey(value: string, prefixes: string[]): boolean {
  return prefixes.some(prefix => value.startsWith(`${prefix}/`))
}

interface FileRow {
  table: string
  id: string
  field: string
  value: string | null
}
const rows: FileRow[] = []

const beats = await prisma.beat.findMany({ select: { id: true, audioKey: true, artKey: true, artUrl: true } })
for (const b of beats) {
  rows.push({ table: 'Beat', id: b.id, field: 'audioKey', value: b.audioKey })
  rows.push({ table: 'Beat', id: b.id, field: 'artKey', value: b.artKey })
  rows.push({ table: 'Beat', id: b.id, field: 'artUrl', value: b.artUrl })
}
const users = await prisma.user.findMany({ select: { id: true, avatar: true, banner: true } })
for (const u of users) {
  rows.push({ table: 'User', id: u.id, field: 'avatar', value: u.avatar })
  rows.push({ table: 'User', id: u.id, field: 'banner', value: u.banner })
}
const playlists = await prisma.playlist.findMany({ select: { id: true, artKey: true } })
for (const pl of playlists) {
  rows.push({ table: 'Playlist', id: pl.id, field: 'artKey', value: pl.artKey })
}

const KEY_PREFIXES = ['audio/', 'artwork/', 'avatars/', 'banners/']
const LEGACY_BUCKET_FOR_PREFIX: Record<string, string> = {
  'audio/': 'beat-audio',
  'artwork/': 'beat-artwork',
  'avatars/': 'beat-artwork',
  'banners/': 'beat-artwork',
}

for (const row of rows) {
  if (!row.value) continue
  if (!looksLikeKey(row.value, KEY_PREFIXES)) {
    // e.g. placeholder `rec/fixture.mp3` keys or avatar initials ("MK") —
    // display values, not files. Left alone.
    console.log(`- ${row.table}.${row.field} on ${row.id}: "${row.value.slice(0, 40)}" is not a storage key — left alone`)
    continue
  }
  const r2Bucket = row.value.startsWith('audio/') ? BUCKET_AUDIO : BUCKET_ARTWORK
  try {
    if (await r2ObjectExists(r2Bucket, row.value)) {
      tally.skipped++
      continue
    }
    const legacyBucket = LEGACY_BUCKET_FOR_PREFIX[KEY_PREFIXES.find(p => row.value!.startsWith(p))!]
    if (legacyBucket) {
      await copyLegacyObject(legacyBucket, row.value, r2Bucket)
      console.log(`+ repaired ${row.table}.${row.field} on ${row.id}: copied ${legacyBucket}/${row.value} → ${r2Bucket}`)
      tally.migrated++
      continue
    }
    console.error(`! failed ${row.table}.${row.field} on ${row.id}: ${row.value} missing in R2 and no legacy source`)
    tally.failed++
  } catch (error) {
    console.error(`! failed ${row.table}.${row.field} on ${row.id}:`, (error as Error).message)
    tally.failed++
  }
}

// ─── 3. legacy URL fields (Beat.artUrl): copy the object, fill the key ────────
const urlRows = beats.filter(b => b.artUrl && !b.artKey)
for (const beat of urlRows) {
  const artUrl = beat.artUrl!
  try {
    // Derive the key from the URL path (e.g. .../beat-artwork/artwork/x/1.png).
    const path = new URL(artUrl).pathname.replace(/^\/+/, '')
    const segments = path.split('/')
    const bucketFromUrl = segments.shift()
    const key = segments.join('/')
    if (!key || !looksLikeKey(key, KEY_PREFIXES)) throw new Error(`cannot derive a key from ${artUrl}`)
    const r2Bucket = key.startsWith('audio/') ? BUCKET_AUDIO : BUCKET_ARTWORK
    if (await r2ObjectExists(r2Bucket, key)) {
      await prisma.beat.update({ where: { id: beat.id }, data: { artKey: key } })
      console.log(`+ Beat ${beat.id}: filled artKey from URL (object already in R2)`)
      tally.skipped++
      continue
    }
    const legacyBucket =
      bucketFromUrl && LEGACY_BUCKETS.includes(bucketFromUrl)
        ? bucketFromUrl
        : LEGACY_BUCKET_FOR_PREFIX[KEY_PREFIXES.find(p => key.startsWith(p))!]
    if (!legacyBucket) throw new Error(`no legacy bucket for ${artUrl}`)
    await copyLegacyObject(legacyBucket, key, r2Bucket)
    await prisma.beat.update({ where: { id: beat.id }, data: { artKey: key } })
    console.log(`+ Beat ${beat.id}: copied cover and filled artKey=${key}`)
    tally.migrated++
  } catch (error) {
    console.error(`! failed Beat.artUrl on ${beat.id}:`, (error as Error).message)
    tally.failed++
  }
}

console.log(`\nSummary: migrated=${tally.migrated} skipped=${tally.skipped} failed=${tally.failed}`)
console.log('Nothing was deleted — legacy files and columns remain until you remove them.')
await prisma.$disconnect()
process.exit(tally.failed > 0 ? 1 : 0)

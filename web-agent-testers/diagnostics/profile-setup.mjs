// Local-only setup for the PROD4ME profile test round.
// Creates dedicated owner + target accounts per persona, local MinIO media,
// beats, playlists and follow lists. Never touches production storage/email.
// Run: node --env-file=.env --env-file=web-agent-testers/accounts.env web-agent-testers/diagnostics/profile-setup.mjs

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3')

const prisma = new PrismaClient()
const ROOT = process.cwd()
const FIXTURES = path.join(ROOT, 'web-agent-testers', 'fixtures')
const PASSWORD = process.env.WAT_PROFILE_SHARED_PASSWORD || 'password123'

const PERSONAS = ['nadia', 'paul', 'ines', 'tom', 'amelie', 'lena', 'arjun']
const PROFILES = {
  nadia: {
    ownerRole: 'PRODUCER',
    ownerName: 'Nadia Profile Owner',
    targetName: 'Nadia Profile Target',
    targetRole: 'PRODUCER',
    targetBio: 'Producer target for Nadia: two beats, one playlist, full profile media.',
    ownerTheme: 'cyan',
    targetTheme: 'coral',
    ownerPlaylist: true,
    targetBeats: 2,
    targetPlaylist: true,
  },
  paul: {
    ownerRole: 'ARTIST',
    ownerName: 'Paul Profile Owner',
    targetName: 'Paul Profile Target',
    targetRole: 'ARTIST',
    targetBio: 'Artist target for Paul: keyboard-friendly profile visit.',
    ownerTheme: 'coral',
    targetTheme: 'blue',
    ownerPlaylist: false,
    targetBeats: 2,
    targetPlaylist: false,
  },
  ines: {
    ownerRole: 'PRODUCER',
    ownerName: 'Ines Profile Owner',
    targetName: 'Ines Profile Target',
    targetRole: 'PRODUCER',
    targetBio: 'Producer target for Ines: playlists and a long follower list.',
    ownerTheme: 'acid',
    targetTheme: 'cyan',
    ownerPlaylist: false,
    targetBeats: 3,
    targetPlaylist: true,
  },
  tom: {
    ownerRole: 'ARTIST',
    ownerName: 'Tom Profile Owner',
    targetName: 'Tom Profile Target',
    targetRole: 'PRODUCER',
    targetBio: 'Producer target for Tom: mobile profile with beats and playlist.',
    ownerTheme: 'blue',
    targetTheme: 'acid',
    ownerPlaylist: false,
    targetBeats: 2,
    targetPlaylist: true,
  },
  amelie: {
    ownerRole: 'PRODUCER',
    ownerName: 'Amelie Profile Owner',
    targetName: 'Amelie Profile Target',
    targetRole: 'PRODUCER',
    targetBio: 'Producer target for Amelie: dark-mode visitor profile.',
    ownerTheme: 'acid',
    targetTheme: 'coral',
    ownerPlaylist: true,
    targetBeats: 2,
    targetPlaylist: true,
  },
  lena: {
    ownerRole: 'ARTIST',
    ownerName: 'Lena Profile Owner',
    targetName: 'Lena Profile Target',
    targetRole: 'ARTIST',
    targetBio: 'Artist target for Lena: reduced-motion profile and theme preview.',
    ownerTheme: 'blue',
    targetTheme: 'cyan',
    ownerPlaylist: false,
    targetBeats: 1,
    targetPlaylist: false,
  },
  arjun: {
    ownerRole: 'PRODUCER',
    ownerName: 'Arjun Profile Owner',
    targetName: 'Arjun Profile Target',
    targetRole: 'PRODUCER',
    targetBio: 'Empty producer target for Arjun: no beats or playlists yet.',
    ownerTheme: 'cyan',
    targetTheme: 'blue',
    ownerPlaylist: false,
    targetBeats: 0,
    targetPlaylist: false,
  },
}

// ─── tiny PNG writer (no image dependency) ──────────────────────────────────
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function makePng(w, h, pixelFn, noise = false) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  let state = 123456789
  for (let y = 0; y < h; y++) {
    const off = y * (w * 4 + 1)
    raw[off] = 0
    for (let x = 0; x < w; x++) {
      let [r, g, b, a] = pixelFn(x, y, w, h)
      if (noise) {
        state = (state * 1664525 + 1013904223) >>> 0
        r = (r + (state & 255)) & 255
        state = (state * 1664525 + 1013904223) >>> 0
        g = (g + (state & 255)) & 255
        state = (state * 1664525 + 1013904223) >>> 0
        b = (b + (state & 255)) & 255
      }
      const i = off + 1 + x * 4
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
      raw[i + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
function avatarPixels(x, y, w, h) {
  const cx = x / w - 0.5
  const cy = y / h - 0.5
  const d = Math.sqrt(cx * cx + cy * cy)
  const ring = Math.sin(d * 30) * 0.5 + 0.5
  return [Math.floor(40 + 180 * ring), Math.floor(90 + 120 * (y / h)), Math.floor(180 - 100 * (x / w)), 255]
}
function bannerPixels(x, y, w, h) {
  const wave = Math.sin((x / w) * Math.PI * 6) * 0.5 + 0.5
  return [Math.floor(30 + 180 * (x / w)), Math.floor(90 + 110 * wave), Math.floor(190 - 150 * (y / h)), 255]
}

function writeFixtures() {
  fs.mkdirSync(FIXTURES, { recursive: true })
  const files = {
    'avatar-square.png': makePng(512, 512, avatarPixels),
    'avatar-replacement.png': makePng(640, 640, (x, y, w, h) => [
      Math.floor(220 - 150 * (x / w)),
      Math.floor(50 + 160 * (y / h)),
      Math.floor(90 + 140 * ((x + y) / (w + h))),
      255,
    ]),
    'avatar-wide.png': makePng(800, 400, bannerPixels),
    'banner-wide.png': makePng(1500, 500, bannerPixels),
    'banner-replacement.png': makePng(1200, 400, (x, y, w, h) => [
      Math.floor(110 + 100 * (y / h)),
      Math.floor(40 + 150 * (x / w)),
      Math.floor(170 - 90 * (y / h)),
      255,
    ]),
    'oversize-avatar.png': makePng(1600, 1600, avatarPixels, true),
  }
  for (const [name, buf] of Object.entries(files)) {
    fs.writeFileSync(path.join(FIXTURES, name), buf)
  }
  fs.writeFileSync(path.join(FIXTURES, 'not-an-image.txt'), 'This is not an image.\n')
  console.log('fixtures:', Object.keys(files).concat('not-an-image.txt').join(', '))
}

async function uploadLocalPng(s3, key, bytes) {
  await s3.send(
    new PutObjectCommand({
      Bucket: 'prod4me-public',
      Key: key,
      Body: bytes,
      ContentType: 'image/png',
      CacheControl: 'public, max-age=300',
    })
  )
}

async function main() {
  writeFixtures()

  const s3 = new S3Client({
    region: process.env.R2_REGION || 'auto',
    endpoint: 'http://localhost:9000',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID || 'minioadmin',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || 'minioadmin',
    },
  })

  // Re-runnable: remove only our namespaced test accounts (cascade their data).
  const removed = await prisma.user.deleteMany({
    where: { OR: [{ email: { startsWith: 'watprofile.' } }, { username: { startsWith: 'watp_' } }, { username: { startsWith: 'watt_' } }] },
  })
  if (removed.count) console.log('removed old profile test users:', removed.count)

  const existingBeat = await prisma.beat.findFirst({ select: { audioKey: true, artPreset: true, peaks: true, durationSec: true }, orderBy: { createdAt: 'asc' } })
  if (!existingBeat) throw new Error('No existing beat found for audio metadata; seed the DB first')
  const seedUsers = await prisma.user.findMany({
    where: { NOT: [{ email: { startsWith: 'watprofile.' } }] },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: 40,
  })
  if (seedUsers.length < 35) throw new Error(`Need at least 35 seed users, found ${seedUsers.length}`)

  const passwordHash = await bcrypt.hash(PASSWORD, 10)
  const avatarBytes = fs.readFileSync(path.join(FIXTURES, 'avatar-square.png'))
  const bannerBytes = fs.readFileSync(path.join(FIXTURES, 'banner-wide.png'))

  const accounts = {}
  const created = []

  async function createUser({ email, username, name, role, bio, theme, avatar, banner }) {
    const user = await prisma.user.create({
      data: {
        email,
        username,
        name,
        role,
        password: passwordHash,
        emailVerifiedAt: new Date(),
        bio,
        theme,
        avatar,
        banner,
      },
    })
    accounts[email] = { id: user.id, username, name, role }
    return user
  }

  async function createBeatsAndPlaylist(user, prefix, beatCount, withPlaylist) {
    const beats = []
    for (let i = 1; i <= beatCount; i++) {
      const beat = await prisma.beat.create({
        data: {
          title: `${prefix} Beat ${i}`,
          bpm: 120 + i * 5,
          musicalKey: 'A minor',
          price: 2500,
          audioKey: existingBeat.audioKey,
          artPreset: existingBeat.artPreset,
          peaks: existingBeat.peaks ?? undefined,
          durationSec: existingBeat.durationSec,
          producerId: user.id,
        },
      })
      beats.push(beat)
    }
    if (withPlaylist && beats.length) {
      const pl = await prisma.playlist.create({
        data: {
          producerId: user.id,
          title: `${prefix} Test Pack`,
          description: `Profile test playlist for ${prefix}.`,
          artPreset: existingBeat.artPreset,
        },
      })
      for (let i = 0; i < Math.min(beats.length, 2); i++) {
        await prisma.beat.update({ where: { id: beats[i].id }, data: { playlistId: pl.id, playlistPosition: i } })
      }
    }
    return beats
  }

  for (const persona of PERSONAS) {
    const cfg = PROFILES[persona]
    const ownerEmail = `watprofile.${persona}.owner@example.com`
    const targetEmail = `watprofile.${persona}.target@example.com`
    const owner = await createUser({
      email: ownerEmail,
      username: `watp_${persona}`,
      name: cfg.ownerName,
      role: cfg.ownerRole,
      bio: `Owner test profile for ${cfg.ownerName}. Initial bio.`,
      theme: cfg.ownerTheme,
      avatar: null,
      banner: null,
    })
    const target = await createUser({
      email: targetEmail,
      username: `watt_${persona}`,
      name: cfg.targetName,
      role: cfg.targetRole,
      bio: cfg.targetBio,
      theme: cfg.targetTheme,
      avatar: `avatars/${'TARGET_ID'}/seed-avatar.png`,
      banner: `banners/${'TARGET_ID'}/seed-banner.png`,
    })
    const avatarKey = `avatars/${target.id}/seed-avatar.png`
    const bannerKey = `banners/${target.id}/seed-banner.png`
    await uploadLocalPng(s3, avatarKey, avatarBytes)
    await uploadLocalPng(s3, bannerKey, bannerBytes)
    await prisma.user.update({ where: { id: target.id }, data: { avatar: avatarKey, banner: bannerKey } })

    await createBeatsAndPlaylist(owner, `${persona} owner`, cfg.ownerRole === 'PRODUCER' ? 3 : 0, cfg.ownerPlaylist)
    await createBeatsAndPlaylist(target, `${persona} target`, cfg.targetBeats, cfg.targetPlaylist)

    // 35 followers on each target, 3 accounts followed by target, target follows owner.
    for (const follower of seedUsers.slice(0, 35)) {
      await prisma.follow.upsert({
        where: { followerId_followingId: { followerId: follower.id, followingId: target.id } },
        create: { followerId: follower.id, followingId: target.id },
        update: {},
      })
    }
    for (const followed of seedUsers.slice(0, 3)) {
      await prisma.follow.upsert({
        where: { followerId_followingId: { followerId: target.id, followingId: followed.id } },
        create: { followerId: target.id, followingId: followed.id },
        update: {},
      })
    }
    await prisma.follow.upsert({
      where: { followerId_followingId: { followerId: target.id, followingId: owner.id } },
      create: { followerId: target.id, followingId: owner.id },
      update: {},
    })

    created.push({ persona, owner: owner.username, target: target.username, ownerRole: cfg.ownerRole, targetRole: cfg.targetRole })
  }

  // Write gitignored environment file consumed by wat via node --env-file.
  const lines = [`WAT_PROFILE_SHARED_PASSWORD=${PASSWORD}`]
  for (const persona of PERSONAS) {
    const P = persona.toUpperCase()
    lines.push(`WAT_PROFILE_${P}_EMAIL=watprofile.${persona}.owner@example.com`)
    lines.push(`WAT_PROFILE_${P}_PASSWORD=${PASSWORD}`)
    lines.push(`WAT_TARGET_${P}_EMAIL=watprofile.${persona}.target@example.com`)
    lines.push(`WAT_TARGET_${P}_PASSWORD=${PASSWORD}`)
  }
  fs.writeFileSync(path.join(ROOT, 'web-agent-testers', 'accounts.env'), lines.join('\n') + '\n')

  // Append/replace account entries in accounts.json (env names only, never values).
  const accountsPath = path.join(ROOT, 'web-agent-testers', 'accounts.json')
  const accountJson = JSON.parse(fs.readFileSync(accountsPath, 'utf8'))
  for (const persona of PERSONAS) {
    const P = persona.toUpperCase()
    accountJson[`profile_${persona}`] = {
      email: { env: `WAT_PROFILE_${P}_EMAIL` },
      password: { env: `WAT_PROFILE_${P}_PASSWORD` },
    }
    accountJson[`target_${persona}`] = {
      email: { env: `WAT_TARGET_${P}_EMAIL` },
      password: { env: `WAT_TARGET_${P}_PASSWORD` },
    }
  }
  fs.writeFileSync(accountsPath, JSON.stringify(accountJson, null, 2) + '\n')

  const counts = await prisma.user.count({ where: { email: { startsWith: 'watprofile.' } } })
  console.log(JSON.stringify({ testUsers: counts, created }, null, 2))
  console.log('setup complete')
}

main()
  .catch((e) => {
    console.error('profile setup failed:', e)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

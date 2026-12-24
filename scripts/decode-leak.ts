/**
 * Decode the inaudible forensic watermark from a leaked audio file and map it
 * to the playback session / account / access history.
 *
 *   node --env-file=.env scripts/decode-leak.ts <audio-file> [--json]
 *
 * Requires audiowmark on PATH and AUDIOWMARK_KEY_PATH. This is read-only;
 * staff review the result before any ban/DMCA action.
 */
import { extractForensicWatermarks } from '../lib/preview/watermark.ts'
import { prisma } from '../lib/prisma.ts'

async function main() {
  const audioPath = process.argv[2]
  if (!audioPath || audioPath.startsWith('--')) {
    console.error('Usage: scripts/decode-leak.ts <audio-file> [--json]')
    process.exitCode = 1
    return
  }
  const asJson = process.argv.includes('--json')

  let payloads: string[]
  try {
    payloads = await extractForensicWatermarks(audioPath)
  } catch (error) {
    console.error('Watermark decode failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
    return
  }
  if (payloads.length === 0) {
    console.log('No watermark payload decoded. The file may be too short, heavily altered, or unmarked.')
    return
  }

  const sessions = await prisma.playbackSession.findMany({
    where: { watermarkId: { in: payloads } },
    include: {
      user: { select: { id: true, username: true, email: true, name: true } },
      accesses: {
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: { beat: { select: { id: true, title: true, producerId: true } } },
      },
    },
  })

  if (asJson) {
    console.log(JSON.stringify({ payloads, matches: sessions }, null, 2))
    return
  }

  console.log(`Decoded payloads: ${payloads.join(', ')}`)
  if (sessions.length === 0) {
    console.log('No matching playback session. Ignore unless the payload is from an archived/rotated key.')
    return
  }
  for (const s of sessions) {
    console.log('\nPlayback session:', s.id)
    console.log('  watermark:', s.watermarkId)
    console.log('  account:', s.user ? `@${s.user.username} (${s.user.email}) id=${s.user.id}` : 'guest')
    console.log('  created:', s.createdAt.toISOString(), 'expires:', s.expiresAt.toISOString())
    console.log('  ipHash:', s.ipHash ?? '-', 'uaHash:', s.userAgentHash ?? '-')
    console.log('  recent accesses:')
    for (const a of s.accesses) {
      console.log(`    ${a.createdAt.toISOString()}  ${a.beat.id}  ${a.beat.title}`)
    }
  }
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

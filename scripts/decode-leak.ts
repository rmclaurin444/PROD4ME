/**
 * Decode the inaudible forensic watermark from a leaked audio file and map it
 * to the playback variant cohort (or legacy per-session mark) plus recent
 * playback sessions/accesses.
 *
 *   node --env-file=.env scripts/decode-leak.ts <audio-file> [--json]
 *
 * Requires audiowmark on PATH and AUDIOWMARK_KEY_PATH. This is read-only;
 * staff review the result before any ban/DMCA action.
 */
import { extractForensicWatermarks } from '../lib/preview/watermark.ts'
import { prisma } from '../lib/prisma.ts'

const SESSION_INCLUDE = {
  user: { select: { id: true, username: true, email: true, name: true } },
  accesses: {
    orderBy: { createdAt: 'desc' as const },
    take: 25,
    include: { beat: { select: { id: true, title: true, producerId: true } } },
  },
}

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

  const variants = await prisma.previewVariant.findMany({
    where: { watermarkId: { in: payloads } },
    include: { beat: { select: { id: true, title: true, producerId: true } } },
  })
  const variantMatches = []
  for (const variant of variants) {
    const artifacts = await prisma.playbackArtifact.findMany({
      where: { objectKey: variant.objectKey },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { session: { include: SESSION_INCLUDE } },
    })
    variantMatches.push({
      watermarkId: variant.watermarkId,
      beat: variant.beat,
      slot: variant.slot,
      objectKey: variant.objectKey,
      sessions: artifacts.map(a => a.session),
    })
  }

  // Backward compatibility with renders generated before variant caching.
  const legacySessions = await prisma.playbackSession.findMany({
    where: { watermarkId: { in: payloads } },
    include: SESSION_INCLUDE,
  })

  if (asJson) {
    console.log(
      JSON.stringify(
        { payloads, variants: variantMatches, legacySessions },
        null,
        2
      )
    )
    return
  }

  console.log(`Decoded payloads: ${payloads.join(', ')}`)
  if (variantMatches.length === 0 && legacySessions.length === 0) {
    console.log('No matching watermark variant or playback session. Ignore unless the payload is from an archived/rotated key.')
    return
  }

  const printSession = (s: (typeof legacySessions)[number]) => {
    console.log('  Playback session:', s.id)
    console.log('    watermark:', s.watermarkId)
    console.log(
      '    account:',
      s.user ? `@${s.user.username} (${s.user.email}) id=${s.user.id}` : 'guest'
    )
    console.log('    created:', s.createdAt.toISOString(), 'expires:', s.expiresAt.toISOString())
    console.log('    ipHash:', s.ipHash ?? '-', 'uaHash:', s.userAgentHash ?? '-')
    console.log('    recent accesses:')
    for (const a of s.accesses) {
      console.log(`      ${a.createdAt.toISOString()}  ${a.beat.id}  ${a.beat.title}`)
    }
  }

  for (const match of variantMatches) {
    console.log('\nPreview variant:', match.watermarkId)
    console.log('  beat:', match.beat.id, match.beat.title)
    console.log('  slot:', match.slot, 'cohort sessions shown:', match.sessions.length)
    for (const session of match.sessions) printSession(session)
  }
  for (const s of legacySessions) {
    console.log('\nLegacy session mark:')
    printSession(s)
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

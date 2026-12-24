/**
 * Backfill / rebuild 60s previews for existing beats.
 *
 *   node --env-file=.env scripts/build-previews.ts --all --concurrency 4
 *   node --env-file=.env scripts/build-previews.ts --all --retry-failed --limit 50
 *   node --env-file=.env scripts/build-previews.ts --beat <beatId>
 *   node --env-file=.env scripts/build-previews.ts --all --force
 *
 * Requires ffmpeg, ffprobe, audiowmark and AUDIOWMARK_KEY_PATH (see DEPLOY.md).
 */
import { prisma } from '../lib/prisma.ts'
import { buildPreviewForBeat } from '../lib/preview/build.ts'

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const beatId = argValue('--beat')
const all = process.argv.includes('--all')
const retryFailed = process.argv.includes('--retry-failed')
const force = process.argv.includes('--force')
const limitRaw = Number.parseInt(argValue('--limit') ?? '0', 10)
const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : undefined
const concurrencyRaw = Number.parseInt(argValue('--concurrency') ?? '4', 10)
const concurrency = Number.isFinite(concurrencyRaw)
  ? Math.max(1, Math.min(8, concurrencyRaw))
  : 4

async function main() {
  let ids: string[]
  if (beatId) {
    ids = [beatId]
  } else if (all) {
    const rows = await prisma.beat.findMany({
      where: force
        ? undefined
        : retryFailed
          ? { OR: [{ previewStatus: { not: 'READY' } }, { previewKey: null }] }
          : { previewStatus: 'PENDING' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { id: true },
    })
    ids = rows.map(row => row.id)
  } else {
    console.error(
      'Usage: scripts/build-previews.ts --all [--retry-failed] [--force] [--limit N] [--concurrency 4] | --beat <beatId>'
    )
    process.exitCode = 1
    return
  }

  let built = 0
  let failed = 0
  let next = 0
  const worker = async () => {
    while (true) {
      const index = next++
      const id = ids[index]
      if (!id) return
      try {
        const result = await buildPreviewForBeat(id)
        built++
        console.log(
          `ok ${id} clip=${result.clipSec.toFixed(1)}s source=${result.sourceDurationSec.toFixed(1)}s key=${result.previewKey}`
        )
      } catch (error) {
        failed++
        console.error(`FAILED ${id}: ${error instanceof Error ? error.message : error}`)
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, ids.length) }, () => worker())
  )
  console.log(`Done: ${built} built, ${failed} failed, ${ids.length} selected`)
  if (failed > 0) process.exitCode = 1
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

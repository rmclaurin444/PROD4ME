/**
 * Measures the Postgres fixed-window rate-limit upsert cost used by
 * /api/events and /api/feed. Run against a disposable database:
 *   DATABASE_URL=<url> node --env-file=.env scripts/measure-rate-limit.ts
 */
import { checkRateLimit } from '../lib/rate-limit.ts'
import { prisma } from '../lib/prisma.ts'

const N = Number(process.env.BENCH_N ?? '1000')

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[index]!
}

async function main() {
  const prefix = `bench:${Date.now().toString(36)}`
  // warm the pool
  for (let i = 0; i < 20; i++) {
    await checkRateLimit(`${prefix}:warm`, 100000, 60_000)
  }
  const timings: number[] = []
  for (let i = 0; i < N; i++) {
    const started = performance.now()
    await checkRateLimit(`${prefix}:${i}`, 100000, 60_000)
    timings.push(performance.now() - started)
  }
  await prisma.rateLimit.deleteMany({ where: { key: { startsWith: prefix } } })
  timings.sort((a, b) => a - b)
  const sum = timings.reduce((acc, value) => acc + value, 0)
  console.log(
    JSON.stringify({
      samples: N,
      meanMs: Number((sum / N).toFixed(3)),
      p50Ms: Number(percentile(timings, 50).toFixed(3)),
      p95Ms: Number(percentile(timings, 95).toFixed(3)),
      p99Ms: Number(percentile(timings, 99).toFixed(3)),
    }),
  )
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

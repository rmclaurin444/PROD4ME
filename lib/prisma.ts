import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

const production = process.env.NODE_ENV === 'production'
const logQueries = process.env.PRISMA_LOG_QUERIES === '1'
const log: Array<'query' | 'warn' | 'error'> = production
  ? ['warn', 'error']
  : logQueries
    ? ['query', 'warn', 'error']
    : ['warn', 'error']

/**
 * Explicit pool size: Postgres has a fixed connection limit, and every web
 * replica plus the worker and pg-boss share it. Override per service with
 * PRISMA_CONNECTION_LIMIT (and DATABASE_URL's own connection_limit wins if
 * already present). Default 10 for the web app, 5 suggest for the worker.
 */
function withConnectionLimit(url: string | undefined): string | undefined {
  if (!url) return url
  const limit = process.env.PRISMA_CONNECTION_LIMIT?.trim() || '10'
  if (!/^\d+$/.test(limit)) return url
  try {
    const parsed = new URL(url)
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', limit)
    }
    return parsed.toString()
  } catch {
    return url
  }
}

const datasourceUrl = withConnectionLimit(process.env.DATABASE_URL)

function createClient(): PrismaClient {
  const client = new PrismaClient({
    log,
    ...(datasourceUrl ? { datasourceUrl } : {}),
  })
  // Short-lived scripts/tests close Prisma at the end; also close the cached
  // pg-boss producer pool so Node can exit (the web server stays alive).
  const originalDisconnect = client.$disconnect.bind(client)
  client.$disconnect = async (...args: Parameters<PrismaClient['$disconnect']>) => {
    try {
      const { stopProducerBoss } = await import('./jobs/queue.ts')
      await stopProducerBoss()
    } catch {
      // queue was never started
    }
    return originalDisconnect(...args)
  }
  return client
}

export const prisma = globalForPrisma.prisma ?? createClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

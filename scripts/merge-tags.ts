/**
 * Merge synonym tags into a canonical tag, then rebuild affected vectors.
 *
 * Usage:
 *   node --env-file=.env scripts/merge-tags.ts --target <tag> --source <tag> [--source <tag> ...]
 *
 * Each ref may be a tag id, slug, or exact name. Run before widening vectors.
 */
import { prisma } from '../lib/prisma.ts'
import { mergeTags } from '../lib/recommendations/tagMerge.ts'

function parseArgs(argv: string[]): { target: string | null; sources: string[] } {
  let target: string | null = null
  const sources: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--target') {
      target = argv[++i] ?? null
    } else if (arg === '--source') {
      const value = argv[++i]
      if (value) sources.push(value)
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node --env-file=.env scripts/merge-tags.ts --target <tag> --source <tag> [--source <tag> ...]')
      process.exit(0)
    }
  }
  return { target, sources }
}

const { target, sources } = parseArgs(process.argv.slice(2))
if (!target || sources.length === 0) {
  console.error('Usage: node --env-file=.env scripts/merge-tags.ts --target <tag> --source <tag> [--source <tag> ...]')
  process.exit(1)
}

try {
  for (const source of sources) {
    const result = await mergeTags(source, target)
    console.log(JSON.stringify(result))
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}

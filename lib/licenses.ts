import { prisma } from '@/lib/prisma'
import { BUCKET_ARTWORK, publicUrl } from '@/lib/storage'
import type { ShapedLicense } from '@/lib/offers'

export async function getArtistLibrary(artistId: string): Promise<ShapedLicense[]> {
  const licenses = await prisma.license.findMany({
    where: { artistId },
    orderBy: { createdAt: 'desc' },
    include: {
      beat: {
        include: {
          producer: { select: { name: true } },
          playlist: { select: { artKey: true, artPreset: true } },
        },
      },
    },
  })

  return licenses.map(license => {
    const inheritedCover = !license.beat.artKey && !license.beat.artPreset && !license.beat.artUrl
    const fallbackArt = inheritedCover ? license.beat.playlist?.artKey ?? null : null
    return {
    id: license.id,
    licenseType: license.licenseType,
    pricePaidCents: license.pricePaidCents,
    createdAt: license.createdAt.toISOString(),
    beat: {
      id: license.beat.id,
      title: license.beat.title,
      price: license.beat.price,
      exclusivePriceCents: license.beat.exclusivePriceCents,
      exclusiveSold: license.beat.exclusiveSold,
      producer: license.beat.producer.name,
      artUrl: license.beat.artKey
        ? publicUrl(BUCKET_ARTWORK, license.beat.artKey)
        : license.beat.artUrl ?? (fallbackArt ? publicUrl(BUCKET_ARTWORK, fallbackArt) : null),
      artPreset: license.beat.artPreset ?? (inheritedCover ? license.beat.playlist?.artPreset ?? null : null),
    },
    }
  })
}

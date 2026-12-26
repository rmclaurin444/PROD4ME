import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isAdmin, staffRole } from '@/lib/admin'
import { getBeats, getOwnBeatsPage, OWN_BEATS_PAGE_SIZE } from '@/lib/beats'
import { getProducerPlaylists, PLAYLISTS_PAGE_SIZE, PLAYLIST_BEATS_PAGE_SIZE } from '@/lib/playlists'
import { getArtistLibrary } from '@/lib/licenses'
import { getReactionState } from '@/lib/reactions'
import { publicUrl, BUCKET_ARTWORK, isMediaKey } from '@/lib/storage'
import { AppShell } from '@/components/app/app-shell'

export default async function Page() {
  const session = await auth()

  // guests land on the public explore feed (read-only, sign-up prompts)
  if (!session?.user?.id) {
    redirect('/explore')
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      interests: { select: { id: true, name: true } },
    },
  })
  if (!user) {
    redirect('/login')
  }

  // Only artists see the genre step, so only their Interests rank the feed.
  const interestNames = user.role === 'ARTIST' ? user.interests.map(tag => tag.name) : []
  const beats = await getBeats(50, interestNames)
  const library = user.role === 'ARTIST' ? await getArtistLibrary(user.id) : []

  // Only the beats being returned on first paint: never load the viewer's
  // entire like/save history (the rest comes with /api/feed pages).
  const reactions = await getReactionState(
    user.id,
    beats.map(beat => beat.id),
  )

  // image URLs for the user's own avatar/banner (through publicUrl, so the
  // /api/media redirect is used when MEDIA_PROXY=1)
  const avatarUrl = user.avatar && isMediaKey(user.avatar) ? publicUrl(BUCKET_ARTWORK, user.avatar) : null
  const bannerUrl = user.banner && isMediaKey(user.banner) ? publicUrl(BUCKET_ARTWORK, user.banner) : null
  const ownedOffers =
    user.role === 'PRODUCER'
      ? await prisma.offer.count({
          where: {
            producerId: user.id,
            status: { in: ['PENDING', 'COUNTERED', 'AWAITING_PAYMENT'] },
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
        })
      : 0

  const [playlists, ownBeatsPage] = await Promise.all([
    user.role === 'PRODUCER'
      ? getProducerPlaylists(user.id, true, {
          take: PLAYLISTS_PAGE_SIZE,
          beatsTake: PLAYLIST_BEATS_PAGE_SIZE,
        })
      : Promise.resolve([]),
    user.role === 'PRODUCER'
      ? getOwnBeatsPage(user.id, 0, OWN_BEATS_PAGE_SIZE)
      : Promise.resolve({ beats: [], nextOffset: null }),
  ])
  const myBeats = ownBeatsPage.beats

  // Prompt 13: own profile follow counts (producer profile header)
  const [followerCount, followingCount] = await Promise.all([
    prisma.follow.count({ where: { followingId: user.id } }),
    prisma.follow.count({ where: { followerId: user.id } }),
  ])

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
        bio: user.bio,
        emailVerified: user.emailVerifiedAt !== null,
        banner: bannerUrl ?? user.banner,
        theme: user.theme,
        avatar: avatarUrl ?? user.avatar,
        followerCount,
        followingCount,
      }}
      beats={beats}
      myBeats={myBeats}
      library={library}
      initialLiked={reactions.liked}
      initialSaved={reactions.saved}
      initialLikeCounts={reactions.likeCounts}
      initialSavedCounts={reactions.saveCounts}
      openOffers={ownedOffers}
      myBeatsHasMore={ownBeatsPage.nextOffset !== null}
      playlistsHasMore={user.role === 'PRODUCER' && playlists.length >= PLAYLISTS_PAGE_SIZE}
      playlists={playlists}
      isAdmin={isAdmin(user.email)}
      isStaff={staffRole(user.email) !== null}
    />
  )
}

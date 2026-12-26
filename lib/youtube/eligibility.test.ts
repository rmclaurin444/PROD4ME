import { describe, expect, it, vi } from 'vitest'
import {
  checkVideoEligibility,
  parseIsoDuration,
  pickLargestThumbnail,
  videoFromApi,
  type YouTubeVideo,
} from './eligibility'
import { getChannelUploadsPage, isYouTubeShort, verifyImportVideos } from './api'

function video(overrides: Partial<YouTubeVideo> = {}): YouTubeVideo {
  return {
    videoId: 'aaaaaaaaaaa',
    title: 'Beat',
    channelId: 'UC-owned',
    channelTitle: 'Producer',
    description: '',
    publishedAt: '2026-01-01T00:00:00Z',
    durationSec: 30,
    privacyStatus: 'public',
    liveBroadcastContent: 'none',
    thumbnailUrl: 'https://i.ytimg.com/vi/aaaaaaaaaaa/maxresdefault.jpg',
    ...overrides,
  }
}

describe('YouTube duration and thumbnails', () => {
  it('parses ISO-8601 durations', () => {
    expect(parseIsoDuration('PT19S')).toBe(19)
    expect(parseIsoDuration('PT4M13S')).toBe(253)
    expect(parseIsoDuration('PT1H2M3S')).toBe(3723)
    expect(parseIsoDuration('P1DT1S')).toBe(86401)
    expect(parseIsoDuration('bogus')).toBe(0)
  })

  it('picks the largest API thumbnail by area', () => {
    expect(
      pickLargestThumbnail({
        default: { url: 'https://img/default.jpg', width: 120, height: 90 },
        high: { url: 'https://img/high.jpg', width: 480, height: 360 },
        maxres: { url: 'https://img/maxres.jpg', width: 1280, height: 720 },
      }),
    ).toBe('https://img/maxres.jpg')
    expect(pickLargestThumbnail(undefined)).toBeNull()
  })

  it('builds a video from API JSON', () => {
    const parsed = videoFromApi({
      id: 'bbbbbbbbbbb',
      snippet: {
        title: 'Exact Title',
        channelId: 'UC-owned',
        liveBroadcastContent: 'none',
        thumbnails: { high: { url: 'https://i.ytimg.com/high.jpg', width: 480, height: 360 } },
      },
      contentDetails: { duration: 'PT3M10S' },
      status: { privacyStatus: 'public' },
    })
    expect(parsed).toMatchObject({
      videoId: 'bbbbbbbbbbb',
      title: 'Exact Title',
      durationSec: 190,
      privacyStatus: 'public',
      thumbnailUrl: 'https://i.ytimg.com/high.jpg',
    })
  })
})

describe('ownership and eligibility', () => {
  it('accepts a short public beat from the connected channel', () => {
    // Short duration alone must not exclude normal beats.
    expect(
      checkVideoEligibility({ video: video({ durationSec: 25 }), connectedChannelId: 'UC-owned', isShort: false }),
    ).toEqual({ ok: true, reason: null })
  })

  it('rejects another channel, private video, live/upcoming, >8 min and Shorts', () => {
    expect(
      checkVideoEligibility({
        video: video({ channelId: 'UC-other' }),
        connectedChannelId: 'UC-owned',
        isShort: false,
      }),
    ).toEqual({ ok: false, reason: 'not_owned' })
    expect(
      checkVideoEligibility({
        video: video({ privacyStatus: 'private' }),
        connectedChannelId: 'UC-owned',
        isShort: false,
      }),
    ).toEqual({ ok: false, reason: 'not_public' })
    expect(
      checkVideoEligibility({
        video: video({ liveBroadcastContent: 'live' }),
        connectedChannelId: 'UC-owned',
        isShort: false,
      }),
    ).toEqual({ ok: false, reason: 'live_or_upcoming' })
    expect(
      checkVideoEligibility({
        video: video({ durationSec: 481 }),
        connectedChannelId: 'UC-owned',
        isShort: false,
      }),
    ).toEqual({ ok: false, reason: 'too_long' })
    expect(
      checkVideoEligibility({
        video: video({ durationSec: 30 }),
        connectedChannelId: 'UC-owned',
        isShort: true,
      }),
    ).toEqual({ ok: false, reason: 'short' })
  })
})

describe('mocked YouTube listing and import verification', () => {
  function listingFetch(): typeof fetch {
    return vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/playlistItems')) {
        return new Response(
          JSON.stringify({
            items: [
              { contentDetails: { videoId: 'aaaaaaaaaaa' } },
              { contentDetails: { videoId: 'bbbbbbbbbbb' } },
              { contentDetails: { videoId: 'ccccccccccc' } },
              { contentDetails: { videoId: 'ddddddddddd' } },
              { contentDetails: { videoId: 'eeeeeeeeeee' } },
              { contentDetails: { videoId: 'fffffffffff' } },
            ],
            nextPageToken: 'NEXT_PAGE',
          }),
          { status: 200 },
        )
      }
      if (url.includes('/videos?')) {
        return new Response(
          JSON.stringify({
            items: [
              // eligible normal 30s beat
              {
                id: 'aaaaaaaaaaa',
                snippet: {
                  title: 'Normal Beat',
                  channelId: 'UC-owned',
                  liveBroadcastContent: 'none',
                  thumbnails: { maxres: { url: 'https://img/a.jpg', width: 1280, height: 720 } },
                },
                contentDetails: { duration: 'PT30S' },
                status: { privacyStatus: 'public' },
              },
              // Short with exactly the same duration (excluded by redirect check)
              {
                id: 'bbbbbbbbbbb',
                snippet: {
                  title: 'Short Beat',
                  channelId: 'UC-owned',
                  liveBroadcastContent: 'none',
                },
                contentDetails: { duration: 'PT30S' },
                status: { privacyStatus: 'public' },
              },
              // private
              {
                id: 'ccccccccccc',
                snippet: { title: 'Private', channelId: 'UC-owned', liveBroadcastContent: 'none' },
                contentDetails: { duration: 'PT30S' },
                status: { privacyStatus: 'private' },
              },
              // live
              {
                id: 'ddddddddddd',
                snippet: { title: 'Live', channelId: 'UC-owned', liveBroadcastContent: 'live' },
                contentDetails: { duration: 'PT30S' },
                status: { privacyStatus: 'public' },
              },
              // > 8 minutes
              {
                id: 'eeeeeeeeeee',
                snippet: { title: 'Long', channelId: 'UC-owned', liveBroadcastContent: 'none' },
                contentDetails: { duration: 'PT9M' },
                status: { privacyStatus: 'public' },
              },
              // other channel
              {
                id: 'fffffffffff',
                snippet: { title: 'Other', channelId: 'UC-other', liveBroadcastContent: 'none' },
                contentDetails: { duration: 'PT30S' },
                status: { privacyStatus: 'public' },
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 404 })
    }) as unknown as typeof fetch
  }

  it('paginates uploads and filters public, non-live, <=8 min non-Shorts', async () => {
    const isShortImpl = vi.fn(async (id: string) => id === 'bbbbbbbbbbb')
    const page = await getChannelUploadsPage({
      accessToken: 'token',
      channelId: 'UC-owned',
      uploadsPlaylistId: 'UU-owned',
      fetchImpl: listingFetch(),
      isShortImpl,
    })
    expect(page.nextPageToken).toBe('NEXT_PAGE')
    expect(page.videos.map(v => v.videoId)).toEqual(['aaaaaaaaaaa'])
    // Only the two short public owned candidates reach the Shorts redirect check.
    expect(isShortImpl).toHaveBeenCalledTimes(2)
  })

  it('detects Shorts from the /shorts redirect, not duration', async () => {
    const normalFetch = vi.fn(
      async () =>
        new Response(null, {
          status: 303,
          headers: { location: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
        }),
    ) as unknown as typeof fetch
    const shortFetch = vi.fn(async () => new Response('ok', { status: 200 })) as unknown as typeof fetch
    expect(await isYouTubeShort('aaaaaaaaaaa', normalFetch)).toBe(false)
    expect(await isYouTubeShort('bbbbbbbbbbb', shortFetch)).toBe(true)
  })

  it('verifies every video belongs to the connected channel and is eligible', async () => {
    const results = await verifyImportVideos({
      accessToken: 'token',
      channelId: 'UC-owned',
      videoIds: ['aaaaaaaaaaa', 'fffffffffff', 'missing1111'],
      fetchImpl: listingFetch(),
      isShortImpl: async () => false,
    })
    expect(results[0].error).toBeNull()
    expect(results[1].error).toBe('not_owned')
    expect(results[2].error).toBe('not_found')
  })
})

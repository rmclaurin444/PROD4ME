import { NextResponse } from 'next/server'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'

/** Public availability check shared with the future App Store client. */
export async function GET(request: Request) {
  const client = new URL(request.url).searchParams.get('client') === 'app' ? 'app' : 'web'
  return NextResponse.json(getYouTubeImportAvailability(client))
}

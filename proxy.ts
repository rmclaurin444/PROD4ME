import NextAuth from 'next-auth'
import { NextRequest, NextResponse, type NextFetchEvent } from 'next/server'
import { authConfig } from '@/lib/auth.config'
import { buildCspHeader, CSP_HEADER_NAME } from '@/lib/csp'

const { auth } = NextAuth(authConfig)
const authMiddleware = auth as unknown as (
  request: NextRequest,
  event: NextFetchEvent,
) => Promise<Response>

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const cspHeader = buildCspHeader(nonce)

  // Next extracts the nonce from the CSP request header and forwards x-nonce
  // to the root layout / server components.
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', cspHeader)

  // Preserve NextAuth's exact authorize/redirect decisions while adding CSP
  // headers to both rendered pages and auth redirects.
  const authResponse = await authMiddleware(request, event)
  const isPassThrough =
    authResponse.headers.get('x-middleware-next') === '1' ||
    (authResponse.status >= 200 && authResponse.status < 300 && !authResponse.headers.get('location'))

  let response: NextResponse
  if (isPassThrough) {
    response = NextResponse.next({ request: { headers: requestHeaders } })
    const getSetCookie = authResponse.headers.getSetCookie
    if (typeof getSetCookie === 'function') {
      for (const cookie of getSetCookie.call(authResponse.headers)) {
        response.headers.append('set-cookie', cookie)
      }
    }
  } else {
    response = new NextResponse(authResponse.body, {
      status: authResponse.status,
      statusText: authResponse.statusText,
      headers: authResponse.headers,
    })
  }

  response.headers.set(CSP_HEADER_NAME, cspHeader)
  response.headers.set('Reporting-Endpoints', 'csp-endpoint="/api/csp-report"')
  return response
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\.png$).*)'],
}

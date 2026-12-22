import { NextResponse } from 'next/server'

/** CSP report sink for the Report-Only policy — accepts reports without storing them. */
export async function POST() {
  return new NextResponse(null, { status: 204 })
}

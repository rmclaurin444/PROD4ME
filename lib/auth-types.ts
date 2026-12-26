/** Claims stored in the encrypted Auth.js JWT (typed via casts where used). */
export type PendingGoogleClaims = {
  sub: string
  email: string
  name: string
  emailVerified: true
}

export type AppJwtClaims = {
  id?: string
  role?: string
  emailVerified?: boolean
  sessionVersion?: number
  pendingGoogle?: PendingGoogleClaims
}

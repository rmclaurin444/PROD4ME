/**
 * Google OAuth configuration. The provider is optional: without both values
 * the Google button is hidden and password login continues to work.
 */
export type GoogleCredentials = {
  clientId: string
  clientSecret: string
}

export function getGoogleCredentials(): GoogleCredentials | null {
  const clientId = process.env.AUTH_GOOGLE_ID?.trim()
  const clientSecret = process.env.AUTH_GOOGLE_SECRET?.trim()
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
}

export function isGoogleSsoConfigured(): boolean {
  return getGoogleCredentials() !== null
}

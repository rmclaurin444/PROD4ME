import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Native shell for protected feed playback. The app loads the existing Next.js
 * site; native Android/iOS plugins add recording detection and capture guards
 * that browsers do not expose. The web build remains the source of truth.
 *
 * Override the loaded site for staging/local native testing with
 * CAPACITOR_SERVER_URL (must be HTTPS except localhost).
 */
const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim() || 'https://prod4me.studio'
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(serverUrl)

const config: CapacitorConfig = {
  appId: 'studio.prod4me.app',
  appName: 'PROD4ME',
  webDir: 'public',
  server: {
    url: serverUrl,
    cleartext: isLocal,
    allowNavigation: [
      'prod4me.studio',
      '*.prod4me.studio',
      'accounts.google.com',
      'checkout.stripe.com',
    ],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#000000',
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#000000',
  },
}

export default config

import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import Script from 'next/script'
import { Providers } from '@/components/providers'
import { TestModeBanner } from '@/components/app/test-mode-banner'
import { tryGetAppUrl } from '@/lib/app-url'
import { isStripeTestMode } from '@/lib/stripe'
import './globals.css'

const DESCRIPTION = 'Discover, upload, and negotiate the next beat on PROD4ME.'

export const metadata: Metadata = {
  // tryGetAppUrl (not getAppUrl) so a local `next build` without APP_URL
  // still works; on Railway APP_URL / RAILWAY_PUBLIC_DOMAIN are set at build.
  metadataBase: new URL(tryGetAppUrl() ?? 'http://localhost:3000'),
  title: {
    default: 'PROD4ME — Your sound. Your terms.',
    template: '%s · PROD4ME',
  },
  description: DESCRIPTION,
  applicationName: 'PROD4ME',
  openGraph: {
    type: 'website',
    siteName: 'PROD4ME',
    title: 'PROD4ME — Your sound. Your terms.',
    description: DESCRIPTION,
  },
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.png',
        type: 'image/png',
        sizes: '512x512',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'white' },
    { media: '(prefers-color-scheme: dark)', color: 'black' },
  ],
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const nonce = (await headers()).get('x-nonce') ?? undefined
  const stripeTestMode = isStripeTestMode()
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        {/* Stripe.js for the embedded Checkout payment form (purchase modal).
            Loaded straight from the CDN — never bundled or self-hosted (PCI).
            'dahlia' track: required by initCheckoutFormSdk. */}
        <Script
          src="https://js.stripe.com/dahlia/stripe.js"
          strategy="afterInteractive"
          nonce={nonce}
        />
        <Providers stripeTestMode={stripeTestMode} nonce={nonce}>
          {stripeTestMode && <TestModeBanner />}
          {children}
        </Providers>
      </body>
    </html>
  )
}

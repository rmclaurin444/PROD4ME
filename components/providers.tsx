'use client'

import { SessionProvider } from 'next-auth/react'
import { ThemeProvider } from 'next-themes'
import { StripeTestModeContext } from '@/components/app/stripe-test-notice'
import { PlaybackGuardProvider } from '@/components/app/playback-guard'

export function Providers({
  children,
  stripeTestMode = false,
  nonce,
}: {
  children: React.ReactNode
  stripeTestMode?: boolean
  nonce?: string
}) {
  return (
    // attribute="class" toggles `.dark` on <html>; the choice persists in
    // localStorage per device. defaultTheme dark keeps the app's original look.
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
    >
      <StripeTestModeContext.Provider value={stripeTestMode}>
        <SessionProvider>
          <PlaybackGuardProvider>{children}</PlaybackGuardProvider>
        </SessionProvider>
      </StripeTestModeContext.Provider>
    </ThemeProvider>
  )
}

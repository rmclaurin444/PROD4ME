import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { safeCallbackPath } from '@/lib/redirect'
import { OnboardingForm } from './onboarding-form'

export const dynamic = 'force-dynamic'

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>
}) {
  const params = await searchParams
  const raw = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl
  const callbackUrl = safeCallbackPath(raw)

  const session = await auth()
  if (session?.user?.id) redirect(callbackUrl)

  const pending = session?.pendingOnboarding
  if (!pending) {
    redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`)
  }

  return (
    <OnboardingForm
      initialName={pending.name}
      email={pending.email}
      callbackUrl={callbackUrl}
    />
  )
}

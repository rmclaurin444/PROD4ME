import { isGoogleSsoConfigured } from '@/lib/sso/config'
import { SignupForm } from './signup-form'

export const dynamic = 'force-dynamic'

export default function SignUpPage() {
  return <SignupForm googleEnabled={isGoogleSsoConfigured()} />
}

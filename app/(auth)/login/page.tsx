import { isGoogleSsoConfigured } from '@/lib/sso/config'
import { LoginForm } from './login-form'

export const dynamic = 'force-dynamic'

export default function LoginPage() {
  return <LoginForm googleEnabled={isGoogleSsoConfigured()} />
}

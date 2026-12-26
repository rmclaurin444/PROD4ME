import { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      role: string
      emailVerified: boolean
      sessionVersion?: number
    } & DefaultSession['user']
    /** Present when Google sign-in succeeded but role/username are still needed. */
    pendingOnboarding?: {
      sub: string
      email: string
      name: string
    }
  }

  interface User {
    role: string
    emailVerified?: boolean
    sessionVersion?: number
  }
}

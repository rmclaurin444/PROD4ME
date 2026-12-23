import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  authIdentity: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: db }))

import {
  findLinkedGoogleUser,
  linkGoogleIdentityToUser,
  resolveGoogleSignIn,
} from './identity'

const dbUser = {
  id: 'user-1',
  email: 'artist@example.com',
  name: 'Artist',
  role: 'ARTIST',
  emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
}

const verifiedProfile = {
  sub: 'google-sub-1',
  email: 'artist@example.com',
  name: 'Artist',
  emailVerified: true,
}

const unverifiedProfile = { ...verifiedProfile, emailVerified: false }

beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (arg: unknown) => {
    if (typeof arg === 'function') return (arg as (tx: typeof db) => unknown)(db)
    return Promise.all(arg as Promise<unknown>[])
  })
  db.authIdentity.update.mockResolvedValue({})
  db.authIdentity.create.mockResolvedValue({})
  db.user.update.mockResolvedValue(dbUser)
})

describe('resolveGoogleSignIn', () => {
  it('rejects unverified Google email without touching the database', async () => {
    const result = await resolveGoogleSignIn(unverifiedProfile)
    expect(result).toEqual({ status: 'rejected' })
    expect(db.authIdentity.findUnique).not.toHaveBeenCalled()
    expect(db.user.findUnique).not.toHaveBeenCalled()
  })

  it('signs in via existing provider subject and refreshes lastUsedAt', async () => {
    db.authIdentity.findUnique.mockResolvedValue({ id: 'id-1', userId: 'user-1', user: dbUser })
    const result = await resolveGoogleSignIn(verifiedProfile)
    expect(result).toEqual({ status: 'user', user: dbUser })
    expect(db.authIdentity.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'id-1' } }),
    )
    expect(db.user.findUnique).not.toHaveBeenCalled()
  })

  it('auto-links a verified email to an existing password account', async () => {
    db.authIdentity.findUnique.mockResolvedValue(null)
    db.user.findUnique.mockResolvedValue({ ...dbUser, emailVerifiedAt: null })
    const result = await resolveGoogleSignIn(verifiedProfile)
    expect(result.status).toBe('user')
    expect(db.authIdentity.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', provider: 'google', providerAccountId: 'google-sub-1' },
    })
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: { emailVerifiedAt: expect.any(Date) },
      }),
    )
  })

  it('creates a pending onboarding identity for a brand-new Google user', async () => {
    db.authIdentity.findUnique.mockResolvedValue(null)
    db.user.findUnique.mockResolvedValue(null)
    const result = await resolveGoogleSignIn(verifiedProfile)
    expect(result).toEqual({
      status: 'pending',
      pending: {
        sub: 'google-sub-1',
        email: 'artist@example.com',
        name: 'Artist',
        emailVerified: true,
      },
    })
    expect(db.authIdentity.create).not.toHaveBeenCalled()
  })

  it('handles a concurrent link race by reading the winning identity', async () => {
    db.authIdentity.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ user: dbUser })
    db.user.findUnique.mockResolvedValue(dbUser)
    const unique = Object.assign(new Error('duplicate'), { code: 'P2002' })
    db.$transaction.mockRejectedValueOnce(unique)
    const result = await resolveGoogleSignIn(verifiedProfile)
    expect(result).toEqual({ status: 'user', user: dbUser })
  })
})

describe('findLinkedGoogleUser', () => {
  it('returns the user for a pending subject once onboarding created the identity', async () => {
    db.authIdentity.findUnique.mockResolvedValue({ userId: 'user-1' })
    db.user.findUnique.mockResolvedValue(dbUser)
    await expect(findLinkedGoogleUser('google-sub-1')).resolves.toEqual(dbUser)
  })

  it('returns null while onboarding has not created the account', async () => {
    db.authIdentity.findUnique.mockResolvedValue(null)
    await expect(findLinkedGoogleUser('google-sub-1')).resolves.toBeNull()
  })
})

describe('linkGoogleIdentityToUser', () => {
  it('links an unlinked verified Google account to the current user', async () => {
    db.user.findUnique.mockResolvedValue(dbUser)
    db.authIdentity.findUnique.mockResolvedValue(null)
    const result = await linkGoogleIdentityToUser('user-1', verifiedProfile)
    expect(result.status).toBe('linked')
    expect(db.authIdentity.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', provider: 'google', providerAccountId: 'google-sub-1' },
    })
  })

  it('rejects linking a Google identity that belongs to another account', async () => {
    db.user.findUnique.mockResolvedValue(dbUser)
    db.authIdentity.findUnique.mockResolvedValue({ id: 'id-1', userId: 'other-user' })
    const result = await linkGoogleIdentityToUser('user-1', verifiedProfile)
    expect(result).toEqual({ status: 'conflict' })
    expect(db.authIdentity.create).not.toHaveBeenCalled()
  })

  it('is idempotent when the same user links the same Google identity', async () => {
    db.user.findUnique.mockResolvedValue(dbUser)
    db.authIdentity.findUnique.mockResolvedValue({ id: 'id-1', userId: 'user-1' })
    const result = await linkGoogleIdentityToUser('user-1', verifiedProfile)
    expect(result.status).toBe('linked')
    expect(db.authIdentity.update).toHaveBeenCalled()
    expect(db.authIdentity.create).not.toHaveBeenCalled()
  })

  it('rejects unverified Google profiles', async () => {
    const result = await linkGoogleIdentityToUser('user-1', unverifiedProfile)
    expect(result.status).toBe('missing_user')
    expect(db.authIdentity.create).not.toHaveBeenCalled()
  })
})

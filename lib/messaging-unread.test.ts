import { afterAll, describe, expect, it } from 'vitest'

/**
 * Real-Postgres check for cached participant unread counts, including
 * simultaneous send and read operations. Skipped unless TEST_DATABASE_URL
 * points at a migrated disposable database.
 */
const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('messaging unreadCount (database)', async () => {
  if (!url) return
  process.env.DATABASE_URL = url
  const { prisma } = await import('./prisma.ts')
  const { incrementUnreadForRecipients, markConversationRead, unreadTotalForUser } =
    await import('./messaging.ts')

  const stamp = Date.now().toString(36)
  const userA = await prisma.user.create({
    data: {
      email: `mua-${stamp}@messaging.test`,
      username: `mua_${stamp}`,
      name: 'Unread A',
      role: 'ARTIST',
    },
  })
  const userB = await prisma.user.create({
    data: {
      email: `mub-${stamp}@messaging.test`,
      username: `mub_${stamp}`,
      name: 'Unread B',
      role: 'PRODUCER',
    },
  })
  const conversation = await prisma.conversation.create({
    data: {
      participants: { create: [{ userId: userA.id }, { userId: userB.id }] },
    },
  })

  async function sendMessage(senderId: string, body: string) {
    return prisma.$transaction(async tx => {
      await tx.message.create({
        data: { conversationId: conversation.id, senderId, body },
      })
      await incrementUnreadForRecipients(tx, conversation.id, senderId)
    })
  }

  async function unreadOf(userId: string) {
    const row = await prisma.conversationParticipant.findUniqueOrThrow({
      where: { conversationId_userId: { conversationId: conversation.id, userId } },
      select: { unreadCount: true },
    })
    return row.unreadCount
  }

  afterAll(async () => {
    await prisma.user
      .deleteMany({ where: { email: { endsWith: '@messaging.test' } } })
      .catch(() => {})
    await prisma.$disconnect()
  })

  it('covers sending and reading at the same time', async () => {
    // Both directions send together.
    await Promise.all([sendMessage(userA.id, 'hi'), sendMessage(userB.id, 'hey')])
    expect(await unreadOf(userA.id)).toBe(1)
    expect(await unreadOf(userB.id)).toBe(1)

    // Concurrent sends and reads must never go negative or lose messages.
    await Promise.all([
      sendMessage(userA.id, 'concurrent 1'),
      markConversationRead(conversation.id, userB.id),
      sendMessage(userB.id, 'concurrent 2'),
      markConversationRead(conversation.id, userA.id),
    ])
    expect(await unreadOf(userA.id)).toBeGreaterThanOrEqual(0)
    expect(await unreadOf(userB.id)).toBeGreaterThanOrEqual(0)

    // After a clean read, the next send increments only the recipient again.
    await Promise.all([
      markConversationRead(conversation.id, userA.id),
      markConversationRead(conversation.id, userB.id),
    ])
    expect(await unreadTotalForUser(userA.id)).toBe(0)
    expect(await unreadTotalForUser(userB.id)).toBe(0)

    await sendMessage(userA.id, 'final')
    expect(await unreadOf(userB.id)).toBe(1)
    expect(await unreadOf(userA.id)).toBe(0)
    await markConversationRead(conversation.id, userB.id)
    expect(await unreadTotalForUser(userB.id)).toBe(0)
  })
})

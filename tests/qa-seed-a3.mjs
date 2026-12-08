// Seed a fresh beat the test artists haven't engaged with
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()
const pa = await prisma.user.findUnique({ where: { email: 'producer-a@resend.dev' } })
const beat = await prisma.beat.upsert({
  where: { id: 'qa-beat-a3' },
  update: {},
  create: {
    id: 'qa-beat-a3',
    title: 'QA Beat A3',
    audioKey: `qa/audio/${pa.id}/a3.mp3`,
    price: 1000,
    producerId: pa.id,
    durationSec: 100,
    peaks: [0.2, 0.8, 1],
  },
})
console.log('QA Beat A3 id:', beat.id)
await prisma.$disconnect()

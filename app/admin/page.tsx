import { notFound, redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { staffRole } from '@/lib/admin'
import { AdminConsole } from '@/components/admin/admin-console'

export const dynamic = 'force-dynamic'

/** Live support console — staff/admin allowlists only. */
export default async function AdminPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/login')
  const role = staffRole(session.user.email)
  if (!role) notFound()
  return <AdminConsole role={role} email={session.user.email ?? ''} />
}

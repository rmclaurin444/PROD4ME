import { notFound, redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/admin'
import { devPanelEnabled } from '@/lib/dev-seed'
import { DevPanel } from '@/components/dev/dev-panel'

export const dynamic = 'force-dynamic'

/**
 * Testing-only dev tools page. Not available in production unless DEV_PANEL=1;
 * live support and analytics live at /admin.
 */
export default async function DevPage() {
  if (!devPanelEnabled()) {
    notFound()
  }
  const session = await auth()

  if (!session?.user?.id) {
    redirect('/login')
  }

  if (!isAdmin(session.user.email)) {
    notFound()
  }

  return <DevPanel devTools />
}

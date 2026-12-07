import { FlaskConical } from 'lucide-react'

/**
 * Global test-mode banner, shown across the bottom of every screen while the
 * platform is in test mode. Mounted once in app/layout.tsx. Fixed at the very
 * bottom on desktop; on mobile it sits just above the bottom nav bar
 * (components/app/sidebar.tsx, z-30).
 */
export function TestModeBanner() {
  return (
    <div
      role="note"
      className="fixed inset-x-0 bottom-16 z-40 flex w-full items-center justify-center gap-2 bg-amber-400 px-4 py-1.5 text-center text-[13px] font-semibold text-black lg:bottom-0"
    >
      <FlaskConical size={14} className="shrink-0" aria-hidden />
      <p>Prods — make your beats free for now, we are still in test mode.</p>
    </div>
  )
}

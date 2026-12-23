import { FlaskConical } from 'lucide-react'

/**
 * Global test-mode banner, mounted once in app/layout.tsx. Sits in normal
 * document flow so it never covers forms, navigation or fixed controls on
 * small phones.
 */
export function TestModeBanner() {
  return (
    <div
      role="note"
      className="relative z-40 flex w-full items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-400 px-3 py-1 text-center text-[11px] font-semibold leading-tight text-black md:px-4 md:text-[13px]"
      data-test-mode-banner
    >
      <FlaskConical size={14} className="shrink-0" aria-hidden />
      <p>Test mode — no real money is charged. Purchases use Stripe test cards.</p>
    </div>
  )
}

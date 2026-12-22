'use client'

import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Nested dialogs (e.g. crop dialog inside Edit Profile) use a stack so only
// the topmost dialog handles Tab/Escape.
const dialogStack: symbol[] = []

/**
 * Move focus into a dialog, trap Tab inside it, close on Escape, and restore
 * focus to the previously focused control when it unmounts.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const container = ref.current
    if (!container) return

    const token = Symbol('dialog')
    dialogStack.push(token)
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const focusable = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
      )

    const focusInitial = () => {
      const first = focusable()[0]
      ;(first ?? container).focus({ preventScroll: true })
    }
    const raf = window.requestAnimationFrame(focusInitial)

    const onKeyDown = (event: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== token) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) {
        event.preventDefault()
        container.focus({ preventScroll: true })
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      if (event.shiftKey) {
        if (active === first || !active || !container.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !active || !container.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKeyDown, true)
      const index = dialogStack.lastIndexOf(token)
      if (index >= 0) dialogStack.splice(index, 1)
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [ref])
}

"use client"

import { useEffect } from "react"

const FEEDBACK_MS = 450
const INTERACTIVE_SELECTOR = 'button, a[data-slot="button"], [role="button"], [role="menuitem"], [role="tab"], [role="option"]'

/** Short feedback for native and library buttons that do not own an async state. */
export function ButtonFeedback() {
  useEffect(() => {
    const locked = new WeakSet<HTMLElement>()

    const handleClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return

      const element = target.closest<HTMLElement>(INTERACTIVE_SELECTOR)
      if (!element) return
      if (element.dataset.feedbackManaged === "true" && !(element instanceof HTMLButtonElement && element.type === "submit")) return
      if (element instanceof HTMLButtonElement && element.disabled) return
      if (element.getAttribute("aria-disabled") === "true") return

      if (locked.has(element)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }

      locked.add(element)
      const priorBusy = element.getAttribute("aria-busy")
      const priorDisabled = element.getAttribute("aria-disabled")
      const priorLabel = element.getAttribute("aria-label")

      requestAnimationFrame(() => {
        if (!locked.has(element) || !element.isConnected) return
        if (element.getAttribute("aria-busy") === "true") return

        element.dataset.clickFeedback = "true"
        if (priorLabel === null) element.setAttribute("aria-label", "Procesando…")
        element.setAttribute("aria-busy", "true")
        element.setAttribute("aria-disabled", "true")
      })

      window.setTimeout(() => {
        locked.delete(element)
        delete element.dataset.clickFeedback
        if (priorLabel === null && element.getAttribute("aria-label") === "Procesando…") element.removeAttribute("aria-label")
        if (element.dataset.feedbackManaged === "true" && element instanceof HTMLButtonElement && element.disabled) return
        if (priorBusy === null) element.removeAttribute("aria-busy")
        else element.setAttribute("aria-busy", priorBusy)
        if (priorDisabled === null) element.removeAttribute("aria-disabled")
        else element.setAttribute("aria-disabled", priorDisabled)
      }, FEEDBACK_MS)
    }

    document.addEventListener("click", handleClick, true)
    return () => document.removeEventListener("click", handleClick, true)
  }, [])

  return null
}

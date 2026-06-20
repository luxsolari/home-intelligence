"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"

export const AmountInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ onChange, ...props }, ref) => {
    const innerRef = React.useRef<HTMLInputElement>(null)
    const pendingCursor = React.useRef<number | null>(null)

    // Merge forwarded ref with our inner ref so callers can still access the node.
    const setRef = React.useCallback(
      (node: HTMLInputElement | null) => {
        (innerRef as React.MutableRefObject<HTMLInputElement | null>).current = node
        if (typeof ref === "function") ref(node)
        else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = node
      },
      [ref],
    )

    // After React re-renders the controlled input it resets the cursor to the
    // end. useLayoutEffect runs after DOM mutations but before paint, so we can
    // silently restore the cursor without any visible flash.
    React.useLayoutEffect(() => {
      if (pendingCursor.current !== null && innerRef.current) {
        innerRef.current.setSelectionRange(pendingCursor.current, pendingCursor.current)
        pendingCursor.current = null
      }
    })

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const rawValue = e.target.value
      const cursorPos = e.target.selectionStart ?? rawValue.length

      // Normalise: commas → dots, strip anything that isn't a digit or dot,
      // collapse multiple dots into one.
      let cleaned = rawValue.replace(/,/g, ".").replace(/[^0-9.]/g, "")
      const parts = cleaned.split(".")
      if (parts.length > 2) {
        cleaned = parts[0] + "." + parts.slice(1).join("")
      }

      // Apply the same transforms to the substring before the cursor so we
      // know where the cursor lands in the cleaned string.
      const beforeCursor = rawValue.slice(0, cursorPos).replace(/,/g, ".").replace(/[^0-9.]/g, "")
      let dotSeen = false
      const normalizedBefore = beforeCursor.replace(/\./g, () => {
        if (!dotSeen) { dotSeen = true; return "." }
        return ""
      })
      pendingCursor.current = Math.min(normalizedBefore.length, cleaned.length)

      e.target.value = cleaned
      onChange?.(e)
    }

    return <Input type="text" inputMode="decimal" onChange={handleChange} ref={setRef} {...props} />
  },
)
AmountInput.displayName = "AmountInput"

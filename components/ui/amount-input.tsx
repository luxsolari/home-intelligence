"use client"

import * as React from "react"
import { Input } from "@/components/ui/text-fields"

export const AmountInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ onChange, ...props }, ref) => {
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target
      const rawValue = input.value
      const cursorPos = input.selectionStart ?? rawValue.length

      // Normalise: commas → dots, strip non-numeric/dot chars, collapse extra dots.
      let cleaned = rawValue.replace(/,/g, ".").replace(/[^0-9.]/g, "")
      const parts = cleaned.split(".")
      if (parts.length > 2) {
        cleaned = parts[0] + "." + parts.slice(1).join("")
      }

      if (cleaned !== rawValue) {
        // Apply the same transforms to the substring before the cursor to find
        // where the cursor lands in the cleaned string.
        const beforeCursor = rawValue.slice(0, cursorPos).replace(/,/g, ".").replace(/[^0-9.]/g, "")
        let dotSeen = false
        const normalizedBefore = beforeCursor.replace(/\./g, () => {
          if (!dotSeen) { dotSeen = true; return "." }
          return ""
        })
        const newCursorPos = Math.min(normalizedBefore.length, cleaned.length)

        // Pre-emptively write the cleaned value to the DOM and position the
        // cursor BEFORE calling onChange. React's reconciliation then compares
        // node.value (already "cleaned") against the new state value (also
        // "cleaned") and skips the DOM write — so the cursor never gets reset.
        input.value = cleaned
        input.setSelectionRange(newCursorPos, newCursorPos)
      }

      onChange?.(e)
    }

    return <Input type="text" inputMode="decimal" onChange={handleChange} ref={ref} {...props} />
  },
)
AmountInput.displayName = "AmountInput"

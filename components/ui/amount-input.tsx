"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"

export const AmountInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ onChange, ...props }, ref) => {
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      // Get current incoming string
      let val = e.target.value

      // Replace commas with dots
      val = val.replace(/,/g, ".")

      // Remove anything that is not a digit or a dot
      val = val.replace(/[^0-9.]/g, "")

      // Ensure at most one dot exists
      const parts = val.split(".")
      if (parts.length > 2) {
        // Keep the first dot, remove the rest
        val = parts[0] + "." + parts.slice(1).join("")
      }

      e.target.value = val

      // Forward to parental handlers if provided
      if (onChange) {
        onChange(e)
      }
    }

    return <Input type="text" inputMode="decimal" onChange={handleChange} ref={ref} {...props} />
  }
)
AmountInput.displayName = "AmountInput"

import type { ReactNode } from "react"

import { DemoBanner } from "@/components/ui/display"
import { isDemoMode } from "@/lib/constants"

/** Show the demo banner before sign-in as well as inside the dashboard. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {isDemoMode() && <DemoBanner />}
      {children}
    </>
  )
}

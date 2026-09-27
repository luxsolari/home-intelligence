import type { ReactNode } from "react"

import { DemoBanner } from "@/components/identity"
import { isDemoMode } from "@/lib/demo"

/** Show the demo banner before sign-in as well as inside the dashboard. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {isDemoMode() && <DemoBanner />}
      {children}
    </>
  )
}

import type { ReactNode } from "react"

import { DemoBanner } from "@/components/demo/demo-banner"
import { isDemoMode } from "@/lib/demo"

/**
 * Exists so the demo banner covers the pages a visitor sees *before* signing in.
 * It used to render only inside the dashboard layout, which meant the first
 * screen on the public demo — the login — carried no indication that it was one.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {isDemoMode() && <DemoBanner />}
      {children}
    </>
  )
}

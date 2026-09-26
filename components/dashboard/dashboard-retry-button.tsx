"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"

export function DashboardRetryButton() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <Button pending={pending} onClick={() => startTransition(() => router.refresh())}>
      Reintentar
    </Button>
  )
}

"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { UserX } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { setShowOrphanedRecords } from "@/lib/actions/orphaned-scope"

interface OrphanedScopeToggleProps {
  initialShow: boolean
}

export function OrphanedScopeToggle({ initialShow }: OrphanedScopeToggleProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [show, setShow] = useState(initialShow)

  const handleToggle = () => {
    if (isPending) return
    const next = !show
    setShow(next) // optimistic update
    startTransition(async () => {
      await setShowOrphanedRecords(next)
      router.refresh()
    })
  }

  return (
    <Button unstyled pending={isPending}
      type="button"
      onClick={handleToggle}
      disabled={isPending}
      className={cn(
        "flex w-full items-center gap-2 border-l-2 px-3 py-2 text-xs font-medium transition-colors",
        show
          ? "border-primary bg-primary/10 text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground",
        isPending && "opacity-60",
      )}
    >
      <UserX className="h-3.5 w-3.5 shrink-0" />
      {show ? "Incl. usuarios eliminados" : "Excl. usuarios eliminados"}
    </Button>
  )
}

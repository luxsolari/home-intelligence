"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Users, User, UserX } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { setDataScope } from "@/lib/actions/data-scope"
import { setShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import type { DataScope } from "@/lib/types"

interface DataScopeToggleProps {
  initialScope: DataScope
}

export function DataScopeToggle({ initialScope }: DataScopeToggleProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [scope, setScope] = useState<DataScope>(initialScope)

  const handleToggle = (newScope: DataScope) => {
    if (newScope === scope || isPending) return
    setScope(newScope) // optimistic update
    startTransition(async () => {
      await setDataScope(newScope)
      router.refresh()
    })
  }

  return (
    <div className="px-3 py-3">
      <p className="tri-label mb-2 px-1">Vista de datos</p>
      <div
        className={cn(
          "flex items-center border bg-muted/50 p-0.5 transition-opacity",
          isPending && "opacity-60",
        )}
      >
        <Button unstyled pending={isPending && scope === "all"}
          type="button"
          onClick={() => handleToggle("all")}
          disabled={isPending}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium transition-colors",
            scope === "all"
              ? "bg-background text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Users className="h-3 w-3" />
          General
        </Button>
        <Button unstyled pending={isPending && scope === "mine"}
          type="button"
          onClick={() => handleToggle("mine")}
          disabled={isPending}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium transition-colors",
            scope === "mine"
              ? "bg-background text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <User className="h-3 w-3" />
          Mis datos
        </Button>
      </div>
    </div>
  )
}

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

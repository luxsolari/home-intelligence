"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Users, User } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { setDataScope } from "@/lib/actions/data-scope"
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

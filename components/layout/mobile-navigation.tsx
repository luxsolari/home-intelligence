"use client"

import { useState } from "react"
import Link from "next/link"
import { Menu } from "lucide-react"

import { HomeIntelligenceMark } from "@/components/brand/home-intelligence-mark"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/dialog"
import type { Profile } from "@/lib/actions/profiles"
import type { AppEnvironment } from "@/lib/env"
import type { DataScope } from "@/lib/types"
import { SidebarNavigation } from "./sidebar"
import { ThemeToggle } from "@/components/theme"

interface MobileNavigationProps {
  profile: Profile
  scope: DataScope
  env: AppEnvironment
  showOrphaned: boolean
  householdName: string | null
}

export function MobileNavigation(props: MobileNavigationProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-h-16 shrink-0 items-center justify-between border-b border-foreground bg-card px-4 dark:border-border/70 lg:hidden">
      <Link href="/" className="flex items-center gap-2.5">
        <HomeIntelligenceMark className="h-9 w-9" />
        <span className="hidden font-display text-sm font-bold uppercase leading-[0.9] tracking-[-0.03em] sm:inline">
          Home <span className="text-primary">Intelligence</span>
        </span>
      </Link>

      <div className="flex items-center gap-2">
        <ThemeToggle compact comfortable />
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon-lg" aria-label="Abrir navegación">
              <Menu className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[min(88vw,22rem)] gap-0 border-foreground bg-card p-0 shadow-none dark:border-border/70 sm:max-w-none">
            <SheetTitle className="sr-only">Navegación principal</SheetTitle>
            <SheetDescription className="sr-only">Accesos a las secciones de Home Intelligence.</SheetDescription>
            <SidebarNavigation {...props} onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
      </div>
    </div>
  )
}

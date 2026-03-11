"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Clock, Users, Lock, Settings2 } from "lucide-react"

const ADMIN_TABS = [
  { key: "solicitudes", label: "Solicitudes", href: "/admin/solicitudes", icon: Clock },
  { key: "usuarios",    label: "Usuarios",    href: "/admin/usuarios",    icon: Users },
  { key: "permisos",    label: "Permisos",    href: "/admin/permisos",    icon: Lock },
  { key: "sistema",     label: "Sistema",     href: "/admin/sistema",     icon: Settings2 },
] as const

export function AdminNav() {
  const pathname = usePathname()

  return (
    <nav className="border-b border-border px-6">
      <div className="flex gap-1 overflow-x-auto">
        {ADMIN_TABS.map((tab) => {
          const isActive = pathname.startsWith(tab.href)
          const Icon = tab.icon
          return (
            <Link
              key={tab.key}
              href={tab.href}
              className={cn(
                "flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm transition-colors",
                isActive
                  ? "border-foreground font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

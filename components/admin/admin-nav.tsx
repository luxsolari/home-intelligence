"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Clock, Users, Lock, Settings2, Palette } from "lucide-react"

const ADMIN_TABS = [
  { key: "solicitudes", label: "Solicitudes", href: "/admin/solicitudes", icon: Clock },
  { key: "usuarios",    label: "Usuarios",    href: "/admin/usuarios",    icon: Users },
  { key: "permisos",    label: "Permisos",    href: "/admin/permisos",    icon: Lock },
  { key: "sistema",     label: "Sistema",     href: "/admin/sistema",     icon: Settings2 },
  { key: "diseno",      label: "Diseño",      href: "/admin/sistema/tri-swiss", icon: Palette },
] as const

/**
 * La ruta activa es la coincidencia más larga, no la primera: `/admin/sistema`
 * es prefijo de `/admin/sistema/tri-swiss`, así que un `startsWith` suelto
 * marcaría las dos entradas a la vez.
 */
function getActiveHref(pathname: string): string | null {
  const matches = ADMIN_TABS.map((tab) => tab.href).filter(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  )
  if (matches.length === 0) return null
  return matches.reduce((longest, href) => (href.length > longest.length ? href : longest))
}

export function AdminNav() {
  const pathname = usePathname()
  const activeHref = getActiveHref(pathname)

  return (
    <>
      {/* Desktop: vertical sticky nav */}
      <nav className="hidden w-48 shrink-0 md:block">
        <div className="sticky top-6 border-l border-border">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeHref === tab.href
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={cn(
                  "-ml-px flex w-full items-center gap-3 border-l-2 px-3 py-2 font-mono text-xs uppercase tracking-[0.12em] transition-colors",
                  isActive
                    ? "border-primary bg-muted font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </Link>
            )
          })}
        </div>
      </nav>

      {/* Mobile: horizontal scrollable tabs */}
      <div className="-mx-6 overflow-x-auto border-b px-6 md:hidden">
        <div className="flex gap-1">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeHref === tab.href
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={cn(
                  "flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 font-mono text-xs uppercase tracking-[0.12em] transition-colors",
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
      </div>
    </>
  )
}

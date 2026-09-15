"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { SidebarUser } from "./sidebar-user"
import { DataScopeToggle } from "./data-scope-toggle"
import { OrphanedScopeToggle } from "./orphaned-scope-toggle"
import type { Profile } from "@/lib/actions/profiles"
import type { DataScope } from "@/lib/types"
import {
  LayoutDashboard,
  Receipt,
  CalendarClock,
  BarChart3,
  CreditCard,
  DollarSign,
  Wallet,
  LineChart,
  Settings,
  Shield,
  Info,
  Inbox,
} from "lucide-react"
import { APP_VERSION, CHANGELOG } from "@/lib/changelog"
import type { AppEnvironment } from "@/lib/env"

const navigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  { name: "Transacciones", href: "/transacciones", icon: Receipt },
  { name: "Proyecciones", href: "/proyecciones", icon: CalendarClock },
  { name: "Balances", href: "/balances", icon: BarChart3 },
  { name: "Suscripciones", href: "/suscripciones", icon: CreditCard },
  { name: "Cotizaciones", href: "/cotizaciones", icon: DollarSign },
  { name: "Cuentas", href: "/cuentas", icon: Wallet },
  { name: "Activos", href: "/activos", icon: LineChart },
]

const secondaryNavigation = [
  { name: "Configuración", href: "/configuracion", icon: Settings },
  { name: `Acerca de · v${APP_VERSION} · ${CHANGELOG[0].title}`, href: "/about", icon: Info },
]

interface SidebarProps {
  profile: Profile
  scope: DataScope
  env: AppEnvironment
  showOrphaned: boolean
}

export function Sidebar({ profile, scope, env, showOrphaned }: SidebarProps) {
  const pathname = usePathname()

  return (
    <aside className="flex h-screen w-64 flex-col border-r border-border bg-card">
      {/* Logo */}
      <div className="flex h-16 items-center justify-between border-b border-border px-6">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-primary">
            <span className="font-display text-sm font-bold text-primary-foreground">H</span>
          </div>
          <span className="font-display text-lg font-bold tracking-tight">Home Intelligence</span>
        </Link>
        <span className="border border-dashed border-foreground/50 px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-foreground/80">
          {env === "production" ? "Live" : env === "preview" ? "Preview" : "Dev"}
        </span>
      </div>

      {/* Scrollable Navigation Area */}
      <div className="flex-1 flex-col overflow-y-auto overflow-x-hidden">
        {/* Main Navigation */}
        <nav className="space-y-1 px-3 py-3">
        <div className="mb-2 px-3 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Principal</div>
        {navigation.map((item) => {
          const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`))
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                isActive
                  ? "font-bold text-foreground"
                  : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.name}
            </Link>
          )
        })}
      </nav>

      {/* Data scope toggle */}
      <div className="border-t border-border">
        <DataScopeToggle initialScope={scope} />
        {/* Orphaned records sub-toggle — admin only, only relevant in "mine" scope */}
        {profile.role === "admin" && scope === "mine" && (
          <div className="px-3 pb-3">
            <OrphanedScopeToggle initialShow={showOrphaned} />
          </div>
        )}
      </div>

      {/* Mis Solicitudes — visible to member and admin, not viewer */}
      {profile.role !== "viewer" && (
        <div className="border-t border-border px-3 py-3">
          <Link
            href="/solicitudes"
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              pathname === "/solicitudes"
                ? "font-bold text-foreground"
                : "font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            <Inbox className="h-4 w-4" />
            Mis Solicitudes
          </Link>
        </div>
      )}

      {/* Admin Navigation */}
      {profile.role === "admin" && (
        <div className="border-t border-border px-3 py-3">
          <Link
            href="/admin/solicitudes"
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              pathname.startsWith("/admin")
                ? "font-bold text-foreground"
                : "font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            <Shield className="h-4 w-4" />
            Administración
          </Link>
        </div>
      )}

      {/* Secondary Navigation */}
      <div className="border-t border-border px-3 py-3">
        {secondaryNavigation.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                isActive
                  ? "font-bold text-foreground"
                  : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.name}
            </Link>
          )
        })}
      </div>
      </div>

      {/* User Footer */}
      <SidebarUser
        name={profile.full_name}
        role={profile.role}
        avatarColor={profile.avatar_color}
        avatarUrl={profile.avatar_url}
      />
    </aside>
  )
}

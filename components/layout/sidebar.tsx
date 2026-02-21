"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { SidebarUser } from "./sidebar-user"
import type { Profile } from "@/lib/actions/profiles"
import {
  LayoutDashboard,
  Receipt,
  Calendar,
  BarChart3,
  CreditCard,
  DollarSign,
  Wallet,
  Upload,
  Settings,
} from "lucide-react"

const navigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  { name: "Transacciones", href: "/transacciones", icon: Receipt },
  { name: "Balance Mensual", href: "/balance-mensual", icon: Calendar },
  { name: "Balance Anual", href: "/balance-anual", icon: BarChart3 },
  { name: "Suscripciones", href: "/suscripciones", icon: CreditCard },
  { name: "Cotizaciones", href: "/cotizaciones", icon: DollarSign },
  { name: "Activos", href: "/activos", icon: Wallet },
  { name: "Importar", href: "/importar", icon: Upload },
]

const secondaryNavigation = [{ name: "Configuración", href: "/configuracion", icon: Settings }]

interface SidebarProps {
  profile: Profile
}

export function Sidebar({ profile }: SidebarProps) {
  const pathname = usePathname()

  return (
    <aside className="flex h-screen w-64 flex-col border-r border-border bg-card">
      {/* Logo */}
      <div className="flex h-16 items-center border-b border-border px-6">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-primary">
            <span className="font-serif text-sm font-bold text-primary-foreground">G</span>
          </div>
          <span className="font-serif text-lg font-bold tracking-tight">GasFin</span>
        </Link>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4">
        <div className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Principal</div>
        {navigation.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.name}
            </Link>
          )
        })}
      </nav>

      {/* Secondary Navigation */}
      <div className="border-t border-border px-3 py-4">
        {secondaryNavigation.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.name}
            </Link>
          )
        })}
      </div>

      {/* User Footer */}
      <SidebarUser
        name={profile.full_name}
        role={profile.role}
        avatarColor={profile.avatar_color}
      />
    </aside>
  )
}

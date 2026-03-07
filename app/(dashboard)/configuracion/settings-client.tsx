"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { SettingsGeneral } from "@/components/configuracion/settings-general"
import { SettingsProjections } from "@/components/configuracion/settings-projections"
import { SettingsVeraz } from "@/components/configuracion/settings-veraz"
import { SettingsCategories } from "@/components/configuracion/settings-categories"
import { SettingsTransactions } from "@/components/configuracion/settings-transactions"
import { SettingsRates } from "@/components/configuracion/settings-rates"
import { SettingsTheme } from "@/components/configuracion/settings-theme"
import { SettingsNotifications } from "@/components/configuracion/settings-notifications"
import { SettingsData } from "@/components/configuracion/settings-data"
import { SettingsUsuarios } from "@/components/configuracion/settings-usuarios"
import type { Category, PendingDeletionWithDetail } from "@/lib/types"
import type { Profile } from "@/lib/actions/profiles"
import {
  Settings,
  Calculator,
  ShieldCheck,
  Tag,
  TrendingUp,
  Palette,
  Bell,
  Database,
  Zap,
  Users,
} from "lucide-react"

const SECTIONS = [
  { key: "general", label: "General", icon: Settings },
  { key: "projections", label: "Proyecciones", icon: Calculator },
  { key: "veraz", label: "Veraz", icon: ShieldCheck },
  { key: "transactions", label: "Transacciones", icon: Zap },
  { key: "categories", label: "Categorias", icon: Tag },
  { key: "rates", label: "Cotizaciones", icon: TrendingUp },
  { key: "theme", label: "Tema", icon: Palette },
  { key: "notifications", label: "Notificaciones", icon: Bell },
  { key: "data", label: "Datos", icon: Database },
  { key: "usuarios", label: "Usuarios", icon: Users },
] as const

type SectionKey = (typeof SECTIONS)[number]["key"]

interface SettingsClientProps {
  settings: Record<string, string>
  categories: Category[]
  usageCounts: Record<string, number>
  stats: Record<string, number>
  profiles: Profile[]
  currentUserId: string
  isAdmin: boolean
  pendingDeletions: PendingDeletionWithDetail[]
}

export function SettingsClient({ settings, categories, usageCounts, stats, profiles, currentUserId, isAdmin, pendingDeletions }: SettingsClientProps) {
  const [active, setActive] = useState<SectionKey>("general")

  return (
    <div className="flex gap-6">
      {/* Vertical tabs (desktop) */}
      <nav className="hidden w-48 shrink-0 md:block">
        <div className="sticky top-6 space-y-1">
          {SECTIONS.map((section) => {
            const Icon = section.icon
            const isActive = active === section.key
            return (
              <button
                key={section.key}
                type="button"
                onClick={() => setActive(section.key)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                  isActive
                    ? "bg-foreground/5 font-medium text-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {section.label}
              </button>
            )
          })}
        </div>
      </nav>

      {/* Horizontal tabs (mobile) */}
      <div className="w-full md:hidden">
        <div className="-mx-6 mb-6 overflow-x-auto border-b px-6">
          <div className="flex gap-1">
            {SECTIONS.map((section) => {
              const Icon = section.icon
              const isActive = active === section.key
              return (
                <button
                  key={section.key}
                  type="button"
                  onClick={() => setActive(section.key)}
                  className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors ${
                    isActive
                      ? "border-foreground font-medium text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {section.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <Card className="hidden flex-1 p-6 md:block">
        {active === "general" && <SettingsGeneral settings={settings} />}
        {active === "projections" && <SettingsProjections settings={settings} />}
        {active === "veraz" && <SettingsVeraz settings={settings} />}
        {active === "transactions" && <SettingsTransactions settings={settings} />}
        {active === "categories" && <SettingsCategories categories={categories} usageCounts={usageCounts} />}
        {active === "rates" && <SettingsRates settings={settings} />}
        {active === "theme" && <SettingsTheme />}
        {active === "notifications" && <SettingsNotifications settings={settings} />}
        {active === "data" && <SettingsData stats={stats} />}
        {active === "usuarios" && <SettingsUsuarios profiles={profiles} currentUserId={currentUserId} isAdmin={isAdmin} pendingDeletions={pendingDeletions} />}
      </Card>

      {/* Mobile content (no card wrapper) */}
      <div className="flex-1 md:hidden">
        {active === "general" && <SettingsGeneral settings={settings} />}
        {active === "projections" && <SettingsProjections settings={settings} />}
        {active === "veraz" && <SettingsVeraz settings={settings} />}
        {active === "transactions" && <SettingsTransactions settings={settings} />}
        {active === "categories" && <SettingsCategories categories={categories} usageCounts={usageCounts} />}
        {active === "rates" && <SettingsRates settings={settings} />}
        {active === "theme" && <SettingsTheme />}
        {active === "notifications" && <SettingsNotifications settings={settings} />}
        {active === "data" && <SettingsData stats={stats} />}
        {active === "usuarios" && <SettingsUsuarios profiles={profiles} currentUserId={currentUserId} isAdmin={isAdmin} pendingDeletions={pendingDeletions} />}
      </div>
    </div>
  )
}

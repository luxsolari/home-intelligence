"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { SettingsProjections } from "@/components/configuracion/settings-projections"
import { SettingsRates } from "@/components/configuracion/settings-rates"
import { SettingsData } from "@/components/configuracion/settings-data"
import {
  Calculator,
  TrendingUp,
  Database,
} from "lucide-react"

const SECTIONS = [
  { key: "projections", label: "Proyecciones", icon: Calculator },
  { key: "rates", label: "Cotizaciones", icon: TrendingUp },
  { key: "data", label: "Datos", icon: Database },
] as const

type SectionKey = (typeof SECTIONS)[number]["key"]

interface AdminSettingsClientProps {
  settings: Record<string, string>
  stats: Record<string, number>
}

export function AdminSettingsClient({ settings, stats }: AdminSettingsClientProps) {
  const [active, setActive] = useState<SectionKey>("projections")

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
        {active === "projections" && <SettingsProjections settings={settings} />}
        {active === "rates" && <SettingsRates settings={settings} />}
        {active === "data" && <SettingsData stats={stats} isAdmin={true} />}
      </Card>

      {/* Mobile content (no card wrapper) */}
      <div className="flex-1 md:hidden">
        {active === "projections" && <SettingsProjections settings={settings} />}
        {active === "rates" && <SettingsRates settings={settings} />}
        {active === "data" && <SettingsData stats={stats} isAdmin={true} />}
      </div>
    </div>
  )
}

"use client"

import { useState } from "react"
import { SettingsProjections } from "@/components/configuracion/settings-projections"
import { SettingsRates } from "@/components/configuracion/settings-rates"
import { SettingsData } from "@/components/configuracion/settings-data"
import { Calculator, TrendingUp, Database } from "lucide-react"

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
    <div className="flex flex-col gap-6">
      {/* Horizontal tabs */}
      <div className="flex gap-1 border-b">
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

      {/* Content */}
      <div>
        {active === "projections" && <SettingsProjections settings={settings} />}
        {active === "rates" && <SettingsRates settings={settings} />}
        {active === "data" && <SettingsData stats={stats} isAdmin={true} />}
      </div>
    </div>
  )
}

"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { SettingsVeraz } from "@/components/configuracion/settings-veraz"
import { SettingsCategories } from "@/components/configuracion/settings-categories"
import { SettingsNotifications } from "@/components/configuracion/settings-notifications"
import { SettingsUsuarios } from "@/components/configuracion/settings-usuarios"
import type { Category } from "@/lib/types"
import type { Profile } from "@/lib/actions/profiles"
import { ShieldCheck, Tag, Bell, Users } from "lucide-react"

const SECTIONS = [
  { key: "veraz", label: "Veraz", icon: ShieldCheck },
  { key: "categories", label: "Categorias", icon: Tag },
  { key: "notifications", label: "Notificaciones", icon: Bell },
  { key: "usuarios", label: "Directorio", icon: Users },
] as const

type SectionKey = (typeof SECTIONS)[number]["key"]

interface SettingsClientProps {
  settings: Record<string, string>
  categories: Category[]
  usageCounts: Record<string, number>
  profiles: Profile[]
  currentUserId: string
  isAdmin: boolean
}

export function SettingsClient({ settings, categories, usageCounts, profiles, currentUserId, isAdmin }: SettingsClientProps) {
  const [active, setActive] = useState<SectionKey>("veraz")

  return (
    <div className="flex min-w-0 flex-col gap-6 md:flex-row">
      {/* Vertical tabs (desktop) */}
      <nav className="hidden w-48 shrink-0 md:block">
        <div className="sticky top-6 border-l border-border">
          {SECTIONS.map((section) => {
            const Icon = section.icon
            const isActive = active === section.key
            return (
              <button
                key={section.key}
                type="button"
                onClick={() => setActive(section.key)}
                className={`flex w-full items-center gap-3 border-l-2 px-3 py-2 text-left font-mono text-xs uppercase tracking-[0.12em] transition-colors ${
                  isActive
                    ? "-ml-px border-primary bg-muted font-semibold text-foreground"
                    : "-ml-px border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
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
                  className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 font-mono text-xs uppercase tracking-[0.12em] transition-colors ${
                    isActive
                      ? "border-primary font-semibold text-foreground"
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
      <Card className="hidden min-w-0 flex-1 p-6 md:block">
        {active === "veraz" && <SettingsVeraz settings={settings} />}
        {active === "categories" && <SettingsCategories categories={categories} usageCounts={usageCounts} currentUserId={currentUserId} isAdmin={isAdmin} profiles={profiles} />}
        {active === "notifications" && <SettingsNotifications settings={settings} />}
        {active === "usuarios" && <SettingsUsuarios profiles={profiles} currentUserId={currentUserId} />}
      </Card>

      {/* Mobile content (no card wrapper) */}
      <div className="min-w-0 flex-1 md:hidden">
        {active === "veraz" && <SettingsVeraz settings={settings} />}
        {active === "categories" && <SettingsCategories categories={categories} usageCounts={usageCounts} currentUserId={currentUserId} isAdmin={isAdmin} profiles={profiles} />}
        {active === "notifications" && <SettingsNotifications settings={settings} />}
        {active === "usuarios" && <SettingsUsuarios profiles={profiles} currentUserId={currentUserId} />}
      </div>
    </div>
  )
}

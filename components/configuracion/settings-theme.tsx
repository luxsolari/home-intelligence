"use client"

import { useEffect, useState, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Monitor, Moon, Sun } from "lucide-react"

const themes = [
  {
    key: "light",
    label: "Claro",
    icon: Sun,
    bg: "#fafafa",
    card: "#ffffff",
    text: "#0a0a0a",
    muted: "#f4f4f5",
    border: "#e4e4e7",
  },
  {
    key: "dark",
    label: "Oscuro",
    icon: Moon,
    bg: "#0a0a0a",
    card: "#18181b",
    text: "#fafafa",
    muted: "#27272a",
    border: "#27272a",
  },
  {
    key: "system",
    label: "Sistema",
    icon: Monitor,
    bg: "linear-gradient(135deg, #fafafa 50%, #0a0a0a 50%)",
    card: "#ffffff",
    text: "#0a0a0a",
    muted: "#f4f4f5",
    border: "#e4e4e7",
  },
] as const

function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function applyTheme(theme: string) {
  const root = document.documentElement
  const resolved = theme === "system" ? getSystemTheme() : theme
  root.classList.remove("light", "dark")
  root.classList.add(resolved)
}

export function SettingsTheme() {
  const [resetDone, setResetDone] = useState(false)
  const [theme, setThemeState] = useState<string>(() => {
    if (typeof window === "undefined") return "system"
    try {
      return localStorage.getItem("theme") || "system"
    } catch {
      return "system"
    }
  })

  const setTheme = useCallback((newTheme: string) => {
    setThemeState(newTheme)
    try { localStorage.setItem("theme", newTheme) } catch {}
    applyTheme(newTheme)
  }, [])

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    // Listen for system preference changes when theme is "system"
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    const handleChange = () => {
      const current = localStorage.getItem("theme") || "system"
      if (current === "system") applyTheme("system")
    }
    mediaQuery.addEventListener("change", handleChange)
    return () => mediaQuery.removeEventListener("change", handleChange)
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Tema</h3>
        <p className="text-sm text-muted-foreground">Personaliza la apariencia de la aplicacion</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {themes.map((t) => {
          const isActive = theme === t.key
          const Icon = t.icon
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTheme(t.key)}
              className={`group relative flex flex-col items-center gap-3 rounded-lg border-2 p-4 transition-all ${
                isActive
                  ? "border-foreground shadow-sm"
                  : "border-transparent hover:border-muted-foreground/25"
              }`}
            >
              {/* Mini preview */}
              <div
                className="flex h-20 w-full overflow-hidden rounded-md border"
                style={{ background: typeof t.bg === "string" && t.bg.includes("gradient") ? t.bg : t.bg }}
              >
                {t.key !== "system" ? (
                  <div className="flex w-full flex-col gap-1 p-2">
                    <div className="h-2 w-8 rounded" style={{ background: t.muted }} />
                    <div className="h-2 w-12 rounded" style={{ background: t.muted }} />
                    <div className="flex flex-1 gap-1">
                      <div className="flex-1 rounded" style={{ background: t.card, border: `1px solid ${t.border}` }} />
                      <div className="flex-1 rounded" style={{ background: t.card, border: `1px solid ${t.border}` }} />
                    </div>
                  </div>
                ) : (
                  <div className="flex w-full items-center justify-center">
                    <Monitor className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4" />
                <span className="text-sm font-medium">{t.label}</span>
              </div>

              {isActive && (
                <div className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-foreground" />
              )}
            </button>
          )
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        {theme === "system"
          ? "La aplicacion seguira automaticamente la preferencia de tu sistema operativo."
          : `Modo ${theme === "dark" ? "oscuro" : "claro"} activado.`}
      </p>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setTheme("system")
            setResetDone(true)
            setTimeout(() => setResetDone(false), 2000)
          }}
        >
          {resetDone ? "Predeterminado restaurado" : "Restaurar predeterminado"}
        </Button>
      </div>
    </div>
  )
}

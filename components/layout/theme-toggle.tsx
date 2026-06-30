"use client"

import { useEffect, useState } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"

type Theme = "light" | "dark" | "system"

const CYCLE: Theme[] = ["light", "dark", "system"]

const ICONS: Record<Theme, React.ElementType> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
}

const LABELS: Record<Theme, string> = {
  light: "Claro",
  dark: "Oscuro",
  system: "Sistema",
}

function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function applyTheme(theme: Theme) {
  const resolved = theme === "system" ? getSystemTheme() : theme
  document.documentElement.classList.remove("light", "dark")
  document.documentElement.classList.add(resolved)
}

export function ThemeToggle() {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system"
    try {
      return (localStorage.getItem("theme") as Theme) || "system"
    } catch {
      return "system"
    }
  })

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    const handleChange = () => {
      const current = (localStorage.getItem("theme") as Theme) || "system"
      if (current === "system") applyTheme("system")
    }
    mediaQuery.addEventListener("change", handleChange)
    return () => mediaQuery.removeEventListener("change", handleChange)
  }, [])

  function cycle() {
    const next = CYCLE[(CYCLE.indexOf(theme) + 1) % CYCLE.length]
    setThemeState(next)
    try { localStorage.setItem("theme", next) } catch {}
    applyTheme(next)
  }

  const Icon = ICONS[theme]

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={cycle}
      className="gap-2"
      title={`Tema: ${LABELS[theme]}`}
    >
      <Icon className="h-4 w-4" />
      <span>{LABELS[theme]}</span>
    </Button>
  )
}

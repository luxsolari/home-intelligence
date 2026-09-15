"use client"

import { useEffect, useState } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import { cn } from "@/lib/utils"

type Theme = "light" | "dark" | "system"

const OPTIONS: { key: Theme; icon: React.ElementType; label: string; shortLabel: string }[] = [
  { key: "light", icon: Sun, label: "Claro", shortLabel: "L" },
  { key: "dark", icon: Moon, label: "Oscuro", shortLabel: "D" },
  { key: "system", icon: Monitor, label: "Sistema", shortLabel: "S" },
]

function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function applyTheme(theme: Theme) {
  const resolved = theme === "system" ? getSystemTheme() : theme
  document.documentElement.classList.remove("light", "dark")
  document.documentElement.classList.add(resolved)
}

export function ThemeToggle({
  compact = false,
  comfortable = false,
}: {
  compact?: boolean
  comfortable?: boolean
}) {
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

  function select(next: Theme) {
    setThemeState(next)
    try { localStorage.setItem("theme", next) } catch {}
    applyTheme(next)
  }

  return (
    <div className="flex w-fit items-center gap-0.5 rounded-md border border-border bg-background p-0.5">
      {OPTIONS.map(({ key, icon: Icon, label, shortLabel }) => (
        <button
          key={key}
          type="button"
          onClick={() => select(key)}
          title={label}
          aria-label={`Tema ${label.toLowerCase()}`}
          aria-pressed={theme === key}
          className={cn(
            "flex items-center rounded text-xs transition-colors",
            compact
              ? cn(comfortable ? "size-10" : "size-7", "justify-center p-0 font-mono")
              : "gap-1.5 px-2 py-1",
            theme === key
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {compact ? (
            <span>{shortLabel}</span>
          ) : (
            <>
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </>
          )}
        </button>
      ))}
    </div>
  )
}

"use client"

import type React from "react"
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import { DEFAULT_TIME_FORMAT, DEFAULT_TIMEZONE } from "@/lib/date-utils"
import { cn } from "@/lib/utils"

// Appearance
type Theme = "light" | "dark" | "system"

const THEME_CHANGE_EVENT = "home-intelligence-theme-change"

const OPTIONS: { key: Theme; icon: React.ElementType; label: string; shortLabel: string }[] = [
  { key: "light", icon: Sun, label: "Claro", shortLabel: "L" },
  { key: "dark", icon: Moon, label: "Oscuro", shortLabel: "D" },
  { key: "system", icon: Monitor, label: "Sistema", shortLabel: "S" },
]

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

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const stored = localStorage.getItem("theme") || "system"
    applyTheme(stored)

    // Listen for system preference changes
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    const handleChange = () => {
      const current = localStorage.getItem("theme") || "system"
      if (current === "system") applyTheme("system")
    }
    mediaQuery.addEventListener("change", handleChange)

    // Listen for storage changes from other tabs
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "theme") applyTheme(e.newValue || "system")
    }
    window.addEventListener("storage", handleStorage)

    return () => {
      mediaQuery.removeEventListener("change", handleChange)
      window.removeEventListener("storage", handleStorage)
    }
  }, [])

  return <>{children}</>
}

function subscribeToTheme(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(THEME_CHANGE_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(THEME_CHANGE_EVENT, callback)
  }
}

function getStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem("theme")
    return stored === "light" || stored === "dark" || stored === "system"
      ? stored
      : "system"
  } catch {
    return "system"
  }
}

function getServerTheme(): Theme {
  return "system"
}

export function ThemeToggle({
  compact = false,
  comfortable = false,
}: {
  compact?: boolean
  comfortable?: boolean
}) {
  const theme = useSyncExternalStore(
    subscribeToTheme,
    getStoredTheme,
    getServerTheme,
  )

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
    try { localStorage.setItem("theme", next) } catch {}
    applyTheme(next)
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }

  return (
    <div className="flex w-fit items-center border border-border bg-background p-0.5">
      {OPTIONS.map(({ key, icon: Icon, label, shortLabel }) => (
        <button
          key={key}
          type="button"
          onClick={() => select(key)}
          title={label}
          aria-label={`Tema ${label.toLowerCase()}`}
          aria-pressed={theme === key}
          className={cn(
            "flex items-center text-xs transition-colors",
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

// Household display time
type TimePreferences = {
  timezone: string
  timeFormat: string
}

const TimePreferencesContext = createContext<TimePreferences>({
  timezone: DEFAULT_TIMEZONE,
  timeFormat: DEFAULT_TIME_FORMAT,
})

export function TimePreferencesProvider({
  timezone,
  timeFormat,
  children,
}: TimePreferences & { children: React.ReactNode }) {
  const value = useMemo(() => ({ timezone, timeFormat }), [timezone, timeFormat])
  return <TimePreferencesContext.Provider value={value}>{children}</TimePreferencesContext.Provider>
}

export function useTimezone(): string {
  return useContext(TimePreferencesContext).timezone
}

export function useTimeFormat(): string {
  return useContext(TimePreferencesContext).timeFormat
}

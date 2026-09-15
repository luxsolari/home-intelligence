"use client"

import { useEffect, useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"

const STORAGE_KEY = "app_privacy_mode"

export function DashboardPrivacyToggle() {
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === "undefined") return false
    return localStorage.getItem(STORAGE_KEY) === "on"
  })

  useEffect(() => {
    document.documentElement.setAttribute("data-privacy-mode", enabled ? "on" : "off")
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off")

    return () => {
      document.documentElement.removeAttribute("data-privacy-mode")
    }
  }, [enabled])

  return (
    <Button
      type="button"
      variant={enabled ? "secondary" : "outline"}
      size="sm"
      aria-pressed={enabled}
      onClick={() => setEnabled((current) => !current)}
      className="gap-2"
    >
      {enabled ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      <span className="hidden sm:inline">Privacidad</span>
    </Button>
  )
}

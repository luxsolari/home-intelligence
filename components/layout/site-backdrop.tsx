"use client"

import { useEffect, useState } from "react"
import Image from "next/image"

import darkBackdrop from "@/public/images/dashboard-financial-editorial-bg-lux-dark.webp"
import lightBackdrop from "@/public/images/dashboard-financial-editorial-bg-lux-light.webp"

type ResolvedTheme = "light" | "dark"

function getResolvedTheme(): ResolvedTheme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light"
}

export function SiteBackdrop() {
  const [theme, setTheme] = useState<ResolvedTheme | null>(null)

  useEffect(() => {
    const root = document.documentElement
    const updateTheme = () => setTheme(getResolvedTheme())

    updateTheme()

    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ["class"] })

    return () => observer.disconnect()
  }, [])

  if (!theme) return null

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-background">
      <Image
        src={theme === "dark" ? darkBackdrop : lightBackdrop}
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover object-[72%_top] opacity-35 dark:opacity-30"
      />
      <div className="absolute inset-0 bg-background/40 dark:bg-background/50" />
      <div className="absolute inset-0 bg-linear-to-b from-background/5 via-background/30 to-background/70" />
    </div>
  )
}

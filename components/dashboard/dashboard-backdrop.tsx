"use client"

import { useEffect, useState } from "react"
import Image from "next/image"

import darkBackdrop from "@/public/images/dashboard-financial-editorial-bg-lux-dark.webp"
import lightBackdrop from "@/public/images/dashboard-financial-editorial-bg-lux-light.webp"

type ResolvedTheme = "light" | "dark"

function getResolvedTheme(): ResolvedTheme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light"
}

export function DashboardBackdrop() {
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
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[clamp(18rem,42vw,32rem)] overflow-hidden"
    >
      <Image
        src={theme === "dark" ? darkBackdrop : lightBackdrop}
        alt=""
        fill
        sizes="(max-width: 1023px) 100vw, calc(100vw - 16rem)"
        className="object-cover object-[72%_top] opacity-45 dark:opacity-35"
      />
      <div className="absolute inset-0 bg-linear-to-b from-background/10 via-background/55 to-background" />
    </div>
  )
}

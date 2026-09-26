"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { RefreshCcw } from "lucide-react"
import { toast } from "@/lib/toast"
import { getAppVersion } from "@/lib/actions/version"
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
        className="object-cover object-[72%_top] opacity-40 dark:opacity-[0.38]"
      />
      <div className="absolute inset-0 bg-background/30 dark:bg-background/35" />
      <div className="absolute inset-0 bg-linear-to-b from-background/5 via-background/20 to-background/55" />
    </div>
  )
}

interface AutoRefreshProps {
  /** Interval in milliseconds. 0 = disabled. */
  interval: number
}

export function AutoRefresh({ interval }: AutoRefreshProps) {
  const router = useRouter()
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (interval <= 0) return

    const start = () => {
      intervalRef.current = setInterval(() => {
        router.refresh()
      }, interval)
    }

    const stop = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stop()
      } else {
        router.refresh()
        start()
      }
    }

    start()
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      stop()
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [interval, router])

  return null
}

interface VersionCheckerProps {
  initialVersion: string;
}

export function VersionChecker({ initialVersion }: VersionCheckerProps) {
  useEffect(() => {
    // Check every 5 minutes (300,000 ms)
    const interval = setInterval(async () => {
      try {
        const currentVersion = await getAppVersion();
        if (currentVersion && currentVersion !== initialVersion) {
          toast({
            title: "Nueva versión disponible",
            variant: "info",
            description: "Hay una actualización de la aplicación lista para usar.",
            icon: <RefreshCcw className="h-4 w-4" />,
            duration: Infinity,
            action: {
              label: "Actualizar",
              onClick: () => window.location.reload(),
            },
          });
          // Clear interval to avoid multiple toasts for the same update
          clearInterval(interval);
        }
      } catch (error) {
        // Ignore errors, could be temporary network failure
        console.error("Error al verificar actualizaciones:", error);
      }
    }, 300000);

    return () => clearInterval(interval);
  }, [initialVersion]);

  return null;
}

"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"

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

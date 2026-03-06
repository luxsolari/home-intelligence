"use client"

import { useEffect } from "react"

interface AutoSyncOnLoadProps {
  enabled: boolean
}

export function AutoSyncOnLoad({ enabled }: AutoSyncOnLoadProps) {
  useEffect(() => {
    if (!enabled) return

    // AbortController lets React Strict Mode's cleanup cancel the first
    // (simulated) mount's request so only the real second mount fires.
    const controller = new AbortController()

    fetch("/api/sync/all-prices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: false }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const payload = await res.json().catch(() => null)
        if (!payload) return
        if (payload.error === "Too soon to sync prices") {
          console.debug("[autosync] skipped by frequency", payload.nextSync)
        } else if (payload.partialSuccess) {
          console.warn("[autosync] partial success", payload)
        } else if (payload.success) {
          console.debug("[autosync] success", payload.syncedAt)
        } else {
          console.error("[autosync] failed", payload)
        }
      })
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          // Non-blocking best-effort sync; endpoint handles schedule checks.
        }
      })

    return () => controller.abort()
  }, [enabled])

  return null
}

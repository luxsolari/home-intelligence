import { NextResponse } from "next/server"
import { syncExchangeRatesFromAPI } from "@/lib/actions/exchange-rates"
import { getSetting, upsertSetting } from "@/lib/actions/settings"

export const dynamic = "force-dynamic"

/**
 * API endpoint for syncing exchange rates
 * Can be called by Vercel Cron or manually via GET request
 * Respects the auto_sync_rates setting and refresh interval
 */
export async function GET(request: Request) {
  try {
    // Check if auto-sync is enabled
    const autoSyncEnabled = await getSetting("auto_sync_rates")
    if (autoSyncEnabled !== "true") {
      return NextResponse.json(
        { success: false, error: "Auto-sync is disabled" },
        { status: 200 },
      )
    }

    // Get the refresh interval (in minutes)
    const refreshIntervalStr = await getSetting("rates_refresh_interval")
    const refreshIntervalMinutes = parseInt(refreshIntervalStr || "5", 10)

    // Get the last sync time
    const lastSyncStr = await getSetting("last_exchange_rates_sync")
    const lastSyncTime = lastSyncStr ? new Date(lastSyncStr) : null

    // Check if enough time has passed since last sync
    const now = new Date()
    if (lastSyncTime) {
      const minutesSinceLastSync = (now.getTime() - lastSyncTime.getTime()) / (1000 * 60)
      if (minutesSinceLastSync < refreshIntervalMinutes) {
        return NextResponse.json(
          {
            success: false,
            error: `Too soon to sync. Next sync in ${Math.ceil(refreshIntervalMinutes - minutesSinceLastSync)} minutes`,
            lastSync: lastSyncTime.toISOString(),
            nextSync: new Date(lastSyncTime.getTime() + refreshIntervalMinutes * 60 * 1000).toISOString(),
          },
          { status: 200 },
        )
      }
    }

    // Perform the sync
    const result = await syncExchangeRatesFromAPI()

    if (result.success) {
      // Update the last sync time
      await upsertSetting("last_exchange_rates_sync", now.toISOString())

      return NextResponse.json({
        success: true,
        message: "Exchange rates synced successfully",
        syncedAt: now.toISOString(),
        rates: result.rates,
      })
    } else {
      return NextResponse.json(
        {
          success: false,
          error: result.error || "Failed to sync exchange rates",
          attemptedAt: now.toISOString(),
        },
        { status: 200 },
      )
    }
  } catch (error) {
    console.error("Error in sync endpoint:", error)
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    )
  }
}

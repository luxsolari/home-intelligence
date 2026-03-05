import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { syncExchangeRatesFromAPI } from "@/lib/actions/exchange-rates"
import { syncCryptoPricesFromAPI } from "@/lib/actions/crypto-prices"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

type SyncRequestBody = {
  force?: boolean
}

async function getSettingAdmin(key: string) {
  const supabase = createAdminClient()
  const { data } = await supabase.from("settings").select("value").eq("key", key).maybeSingle()
  return data?.value ?? null
}

async function upsertSettingsAdmin(entries: Array<{ key: string; value: string }>) {
  const supabase = createAdminClient()
  for (const entry of entries) {
    const { data: existing } = await supabase.from("settings").select("id").eq("key", entry.key).maybeSingle()
    if (existing) {
      await supabase.from("settings").update({ value: entry.value, updated_at: new Date().toISOString() }).eq("key", entry.key)
    } else {
      await supabase.from("settings").insert({ key: entry.key, value: entry.value })
    }
  }
}

async function shouldSkipByInterval() {
  const refreshIntervalStr = await getSettingAdmin("rates_refresh_interval")
  const refreshIntervalMinutes = parseInt(refreshIntervalStr || "5", 10)

  const lastSyncStr = (await getSettingAdmin("last_all_prices_sync")) || (await getSettingAdmin("last_exchange_rates_sync"))
  const lastSyncTime = lastSyncStr ? new Date(lastSyncStr) : null
  const now = new Date()

  if (lastSyncTime) {
    const minutesSinceLastSync = (now.getTime() - lastSyncTime.getTime()) / (1000 * 60)
    if (minutesSinceLastSync < refreshIntervalMinutes) {
      return {
        skip: true,
        now,
        nextSync: new Date(lastSyncTime.getTime() + refreshIntervalMinutes * 60 * 1000),
      }
    }
  }

  return { skip: false, now }
}

export async function POST(request: Request) {
  try {
    const body = ((await request.json().catch(() => ({}))) || {}) as SyncRequestBody
    const force = body.force === true

    if (!force) {
      const intervalCheck = await shouldSkipByInterval()
      if (intervalCheck.skip) {
        return NextResponse.json(
          {
            success: false,
            error: "Too soon to sync prices",
            nextSync: intervalCheck.nextSync?.toISOString(),
          },
          { status: 200 },
        )
      }
    }

    const syncRunId = randomUUID()
    const now = new Date()
    const trackedCryptos = (await getSettingAdmin("tracked_cryptos")) || undefined

    const [ratesResult, cryptoResult] = await Promise.all([
      syncExchangeRatesFromAPI({ syncRunId, useAdmin: true }),
      syncCryptoPricesFromAPI(trackedCryptos, { syncRunId, useAdmin: true }),
    ])

    if (!ratesResult.success && !cryptoResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Failed to sync all prices",
          ratesError: ratesResult.error,
          cryptoError: cryptoResult.error,
          syncRunId,
          attemptedAt: now.toISOString(),
        },
        { status: 200 },
      )
    }

    const settingsToUpsert: Array<{ key: string; value: string }> = [{ key: "last_all_prices_sync", value: now.toISOString() }]
    if (ratesResult.success) settingsToUpsert.push({ key: "last_exchange_rates_sync", value: now.toISOString() })
    if (cryptoResult.success) settingsToUpsert.push({ key: "last_crypto_prices_sync", value: now.toISOString() })
    await upsertSettingsAdmin(settingsToUpsert)

    return NextResponse.json({
      success: ratesResult.success && cryptoResult.success,
      partialSuccess: ratesResult.success !== cryptoResult.success,
      message:
        ratesResult.success && cryptoResult.success
          ? "All prices synced successfully"
          : "Partial sync completed",
      syncRunId,
      syncedAt: now.toISOString(),
      rates: ratesResult.rates,
      crypto: cryptoResult.prices,
      ratesError: ratesResult.success ? undefined : ratesResult.error,
      cryptoError: cryptoResult.success ? undefined : cryptoResult.error,
    })
  } catch (error) {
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

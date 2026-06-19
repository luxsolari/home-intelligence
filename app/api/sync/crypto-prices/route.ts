import { NextResponse } from "next/server"
import { syncCryptoPricesFromAPI } from "@/lib/actions/crypto-prices"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

type SyncRequestBody = {
  force?: boolean
  syncRunId?: string
}

const DEFAULT_REFRESH_INTERVAL_MINUTES = 5

function parseRefreshIntervalMinutes(value: string | null): number {
  const parsed = Number.parseInt(value || "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_REFRESH_INTERVAL_MINUTES
}

function parseIsoDate(value: string | null): Date | null {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) ? parsed : null
}

async function getSettingAdmin(key: string) {
  const supabase = createAdminClient()
  const { data } = await supabase.from("settings").select("value").eq("key", key).maybeSingle()
  return data?.value ?? null
}

async function upsertSettingAdmin(key: string, value: string) {
  const supabase = createAdminClient()
  const { data: existing } = await supabase.from("settings").select("id").eq("key", key).maybeSingle()
  if (existing) {
    await supabase.from("settings").update({ value, updated_at: new Date().toISOString() }).eq("key", key)
  } else {
    await supabase.from("settings").insert({ key, value })
  }
}

async function shouldSkipByInterval(lastSyncKey: string) {
  const refreshIntervalStr = await getSettingAdmin("rates_refresh_interval")
  const refreshIntervalMinutes = parseRefreshIntervalMinutes(refreshIntervalStr)

  const lastSyncStr = await getSettingAdmin(lastSyncKey)
  const lastSyncTime = parseIsoDate(lastSyncStr)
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

async function runCryptoSync(body: SyncRequestBody) {
  const force = body.force === true

  if (!force) {
    const autoSyncEnabled = await getSettingAdmin("auto_sync_rates")
    if (autoSyncEnabled !== "true") {
      return NextResponse.json({ success: false, error: "Auto-sync is disabled" }, { status: 200 })
    }

    const intervalCheck = await shouldSkipByInterval("last_crypto_prices_sync")
    if (intervalCheck.skip) {
      return NextResponse.json(
        {
          success: false,
          error: "Too soon to sync crypto prices",
          nextSync: intervalCheck.nextSync?.toISOString(),
        },
        { status: 200 },
      )
    }
  }

  const now = new Date()
  const trackedCryptos = (await getSettingAdmin("tracked_cryptos")) || undefined
  const customCryptosRaw = await getSettingAdmin("custom_cryptos")
  const coinMetaOverrides: Record<string, { symbol: string; name: string }> = {}
  try {
    const parsed = JSON.parse(customCryptosRaw || "[]")
    if (Array.isArray(parsed)) {
      for (const coin of parsed) {
        if (coin?.id && coin?.symbol) {
          coinMetaOverrides[String(coin.id)] = { symbol: String(coin.symbol).toUpperCase(), name: String(coin.name || coin.id) }
        }
      }
    }
  } catch { /* ignore malformed JSON */ }
  const result = await syncCryptoPricesFromAPI(trackedCryptos, { syncRunId: body.syncRunId, useAdmin: true, coinMetaOverrides })

  if (!result.success) {
    return NextResponse.json(
      {
        success: false,
        error: result.error || "Failed to sync crypto prices",
        attemptedAt: now.toISOString(),
      },
      { status: 200 },
    )
  }

  await upsertSettingAdmin("last_crypto_prices_sync", now.toISOString())

  return NextResponse.json({
    success: true,
    message: "Crypto prices synced successfully",
    syncedAt: now.toISOString(),
    prices: result.prices,
  })
}

export async function POST(request: Request) {
  try {
    const body = ((await request.json().catch(() => ({}))) || {}) as SyncRequestBody
    return await runCryptoSync(body)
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

import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { syncExchangeRatesFromAPI } from "@/lib/actions/exchange-rates"
import { syncCryptoPricesFromAPI } from "@/lib/actions/crypto-prices"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

type SyncRequestBody = {
  force?: boolean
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

async function shouldSyncByInterval(lastSyncKey: string, refreshIntervalMinutes: number) {
  const lastSyncStr = await getSettingAdmin(lastSyncKey)
  const lastSyncTime = parseIsoDate(lastSyncStr)
  const now = new Date()

  if (!lastSyncTime) {
    return { shouldSync: true, now, nextSync: null as string | null }
  }

  const nextSyncAt = new Date(lastSyncTime.getTime() + refreshIntervalMinutes * 60 * 1000)
  const shouldSync = now.getTime() >= nextSyncAt.getTime()

  return {
    shouldSync,
    now,
    nextSync: nextSyncAt.toISOString(),
  }
}

export async function POST(request: Request) {
  try {
    const body = ((await request.json().catch(() => ({}))) || {}) as SyncRequestBody
    const force = body.force === true
    const now = new Date()

    const refreshIntervalMinutes = parseRefreshIntervalMinutes(await getSettingAdmin("rates_refresh_interval"))
    const [exchangeCheck, cryptoCheck] = await Promise.all([
      shouldSyncByInterval("last_exchange_rates_sync", refreshIntervalMinutes),
      shouldSyncByInterval("last_crypto_prices_sync", refreshIntervalMinutes),
    ])

    if (!force) {
      if (!exchangeCheck.shouldSync && !cryptoCheck.shouldSync) {
        return NextResponse.json(
          {
            success: false,
            error: "Too soon to sync prices",
            nextSync: {
              exchangeRates: exchangeCheck.nextSync,
              cryptoPrices: cryptoCheck.nextSync,
            },
          },
          { status: 200 },
        )
      }
    }

    const syncRunId = randomUUID()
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

    const shouldSyncRates = force || exchangeCheck.shouldSync
    const shouldSyncCrypto = force || cryptoCheck.shouldSync

    const skippedRatesResult: Awaited<ReturnType<typeof syncExchangeRatesFromAPI>> = {
      success: true,
      rates: [],
    }
    const skippedCryptoResult: Awaited<ReturnType<typeof syncCryptoPricesFromAPI>> = {
      success: true,
      prices: [],
    }

    const [ratesResult, cryptoResult] = await Promise.all([
      shouldSyncRates
        ? syncExchangeRatesFromAPI({ syncRunId, useAdmin: true })
        : Promise.resolve(skippedRatesResult),
      shouldSyncCrypto
        ? syncCryptoPricesFromAPI(trackedCryptos, { syncRunId, useAdmin: true, coinMetaOverrides })
        : Promise.resolve(skippedCryptoResult),
    ])

    const attemptedRatesSync = shouldSyncRates
    const attemptedCryptoSync = shouldSyncCrypto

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
    if (attemptedRatesSync && ratesResult.success) {
      settingsToUpsert.push({ key: "last_exchange_rates_sync", value: now.toISOString() })
    }
    if (attemptedCryptoSync && cryptoResult.success) {
      settingsToUpsert.push({ key: "last_crypto_prices_sync", value: now.toISOString() })
    }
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
      attempted: {
        exchangeRates: attemptedRatesSync,
        cryptoPrices: attemptedCryptoSync,
      },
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

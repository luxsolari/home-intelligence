import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { syncExchangeRatesFromAPI } from "@/features/market/market-data"
import { syncCryptoPricesFromAPI } from "@/features/market/crypto-prices"
import { syncMarketPricesFromAPI, syncFciPricesFromAPI } from "@/features/market/market-data"
import { snapshotInvestmentValuations } from "@/features/investments/actions/portfolio"
import { createClient } from "@/lib/supabase/server"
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
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ success: false, error: "No autenticado" }, { status: 401 })
    }

    const body = ((await request.json().catch(() => ({}))) || {}) as SyncRequestBody
    const force = body.force === true
    const now = new Date()

    const refreshIntervalMinutes = parseRefreshIntervalMinutes(await getSettingAdmin("rates_refresh_interval"))
    const [exchangeCheck, cryptoCheck, marketCheck, fciCheck] = await Promise.all([
      shouldSyncByInterval("last_exchange_rates_sync", refreshIntervalMinutes),
      shouldSyncByInterval("last_crypto_prices_sync", refreshIntervalMinutes),
      shouldSyncByInterval("last_market_prices_sync", refreshIntervalMinutes),
      shouldSyncByInterval("last_fci_prices_sync", refreshIntervalMinutes),
    ])

    if (!force) {
      if (!exchangeCheck.shouldSync && !cryptoCheck.shouldSync && !marketCheck.shouldSync && !fciCheck.shouldSync) {
        return NextResponse.json(
          {
            success: false,
            error: "Too soon to sync prices",
            nextSync: {
              exchangeRates: exchangeCheck.nextSync,
              cryptoPrices: cryptoCheck.nextSync,
              marketPrices: marketCheck.nextSync,
              fciPrices: fciCheck.nextSync,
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
    const shouldSyncMarket = force || marketCheck.shouldSync
    const shouldSyncFci = force || fciCheck.shouldSync

    const skippedRatesResult: Awaited<ReturnType<typeof syncExchangeRatesFromAPI>> = {
      success: true,
      rates: [],
    }
    const skippedCryptoResult: Awaited<ReturnType<typeof syncCryptoPricesFromAPI>> = {
      success: true,
      prices: [],
    }
    const skippedMarketResult: Awaited<ReturnType<typeof syncMarketPricesFromAPI>> = {
      success: true,
      prices: [],
    }
    const skippedFciResult: Awaited<ReturnType<typeof syncFciPricesFromAPI>> = {
      success: true,
      prices: [],
    }

    const [ratesResult, cryptoResult, marketResult, fciResult] = await Promise.all([
      shouldSyncRates
        ? syncExchangeRatesFromAPI({ syncRunId, useAdmin: true })
        : Promise.resolve(skippedRatesResult),
      shouldSyncCrypto
        ? syncCryptoPricesFromAPI(trackedCryptos, { syncRunId, useAdmin: true, coinMetaOverrides })
        : Promise.resolve(skippedCryptoResult),
      shouldSyncMarket
        ? syncMarketPricesFromAPI({ syncRunId, useAdmin: true })
        : Promise.resolve(skippedMarketResult),
      shouldSyncFci
        ? syncFciPricesFromAPI({ syncRunId, useAdmin: true })
        : Promise.resolve(skippedFciResult),
    ])

    const attemptedRatesSync = shouldSyncRates
    const attemptedCryptoSync = shouldSyncCrypto
    const attemptedMarketSync = shouldSyncMarket
    const attemptedFciSync = shouldSyncFci

    if (!ratesResult.success && !cryptoResult.success && !marketResult.success && !fciResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Failed to sync all prices",
          ratesError: ratesResult.error,
          cryptoError: cryptoResult.error,
          marketError: marketResult.error,
          fciError: fciResult.error,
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
    if (attemptedMarketSync && marketResult.success) {
      settingsToUpsert.push({ key: "last_market_prices_sync", value: now.toISOString() })
    }
    if (attemptedFciSync && fciResult.success) {
      settingsToUpsert.push({ key: "last_fci_prices_sync", value: now.toISOString() })
    }
    await upsertSettingsAdmin(settingsToUpsert)

    // Refresh today's per-account valuation snapshot (cheap — no external calls, just reads
    // whatever prices/rates are cached above). Best-effort: never fails the whole route.
    const snapshotResult = await snapshotInvestmentValuations().catch((err) => ({
      success: false,
      error: err instanceof Error ? err.message : String(err),
    }))

    const allSucceeded = ratesResult.success && cryptoResult.success && marketResult.success && fciResult.success
    const anySucceeded = ratesResult.success || cryptoResult.success || marketResult.success || fciResult.success

    return NextResponse.json({
      success: allSucceeded,
      partialSuccess: anySucceeded && !allSucceeded,
      message: allSucceeded ? "All prices synced successfully" : "Partial sync completed",
      syncRunId,
      syncedAt: now.toISOString(),
      rates: ratesResult.rates,
      crypto: cryptoResult.prices,
      market: marketResult.prices,
      fci: fciResult.prices,
      ratesError: ratesResult.success ? undefined : ratesResult.error,
      cryptoError: cryptoResult.success ? undefined : cryptoResult.error,
      marketError: marketResult.success ? undefined : marketResult.error,
      fciError: fciResult.success ? undefined : fciResult.error,
      valuationSnapshot: snapshotResult.success ? "ok" : "failed",
      valuationSnapshotError: snapshotResult.success ? undefined : snapshotResult.error,
      attempted: {
        exchangeRates: attemptedRatesSync,
        cryptoPrices: attemptedCryptoSync,
        marketPrices: attemptedMarketSync,
        fciPrices: attemptedFciSync,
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

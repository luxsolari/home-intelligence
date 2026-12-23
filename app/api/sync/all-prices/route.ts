import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import {
  syncExchangeRatesFromAPI,
  syncCryptoPricesFromAPI,
  syncMarketPricesFromAPI,
  syncFciPricesFromAPI,
} from "@/features/market/sync"
import { syncProviderMarketHistory } from "@/features/market/history"
import { MARKET_HISTORY_RETENTION_KEY, normalizeMarketHistoryRetentionDays } from "@/features/market/retention"
import { snapshotInvestmentValuations } from "@/features/investments/snapshots"
import { getCurrentProfile } from "@/features/people/profiles"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { createAdminClient } from "@/lib/supabase/admin"
import { logSecurityEvent } from "@/lib/security-events"
import { isDemoMode } from "@/lib/constants"
import { getDateOnlyInTZ } from "@/lib/date-utils"

export const dynamic = "force-dynamic"
export const maxDuration = 60

type SyncRequestBody = {
  force?: boolean
}

const DEFAULT_REFRESH_INTERVAL_MINUTES = 5

async function readSyncBody(request: Request): Promise<SyncRequestBody> {
  const reader = request.body?.getReader()
  if (!reader) return {}
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 1024) throw new RangeError("Sync body limit")
      chunks.push(value)
    }
  } finally { await reader.cancel().catch(() => {}) }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  const body = size ? JSON.parse(new TextDecoder().decode(bytes)) : {}
  if (!body || typeof body !== "object" || Array.isArray(body)
    || (body.force !== undefined && typeof body.force !== "boolean")) throw new Error("Invalid sync body")
  return { force: body.force }
}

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
  const { data, error } = await supabase.from("settings").select("value").eq("key", key).maybeSingle()
  if (error) throw new Error("No se pudo leer la configuración de sincronización")
  return data?.value ?? null
}

async function upsertSettingsAdmin(entries: Array<{ key: string; value: string }>) {
  const supabase = createAdminClient()
  const updatedAt = new Date().toISOString()
  const { error } = await supabase
    .from("settings")
    .upsert(entries.map((entry) => ({ ...entry, updated_at: updatedAt })), { onConflict: "key" })
  if (error) throw new Error("No se pudo guardar el estado de sincronización")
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
    const profile = await getCurrentProfile()
    if (!profile || profile.deleted_at) {
      return NextResponse.json({ success: false, error: "No autenticado" }, { status: 401 })
    }
    if (profile.role !== "admin") {
      return NextResponse.json({ success: false, error: "Solo los administradores pueden sincronizar cotizaciones" }, { status: 403 })
    }
    if (isDemoMode()) {
      return NextResponse.json({ success: false, error: "La sincronización está deshabilitada en la demo" }, { status: 403 })
    }

    let body: SyncRequestBody
    try { body = await readSyncBody(request) } catch (error) {
      return NextResponse.json({ success: false, error: "La solicitud de sincronización no es válida" }, {
        status: error instanceof RangeError ? 413 : 400,
      })
    }
    const force = body.force === true
    const now = new Date()

    const [refreshIntervalRaw, retentionRaw, lastHistoryRaw, timezone] = await Promise.all([
      getSettingAdmin("rates_refresh_interval"),
      getSettingAdmin(MARKET_HISTORY_RETENTION_KEY),
      getSettingAdmin("last_market_history_sync"),
      getHouseholdTimezone(),
    ])
    const refreshIntervalMinutes = parseRefreshIntervalMinutes(refreshIntervalRaw)
    const retentionDays = normalizeMarketHistoryRetentionDays(retentionRaw)
    const lastHistoryDate = parseIsoDate(lastHistoryRaw)
    const historySyncedToday = lastHistoryDate !== null
      && getDateOnlyInTZ(lastHistoryDate, timezone) === getDateOnlyInTZ(now, timezone)
    const shouldSyncHistory = force || !historySyncedToday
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
    const control = createAdminClient()
    const { data: gate, error: gateError } = await control.rpc("try_start_price_sync", {
      p_token: syncRunId, p_actor: profile.id,
    })
    if (gateError || !gate) {
      logSecurityEvent("sync_control_unavailable", { runId: syncRunId })
      return NextResponse.json({ success: false, error: "No se pudo reservar la sincronización" }, { status: 503 })
    }
    if (!gate.acquired) {
      return NextResponse.json({ success: false, error: gate.reason === "busy"
        ? "Ya hay una sincronización en curso" : "Esperá antes de volver a sincronizar" }, {
        status: gate.reason === "busy" ? 409 : 429,
        headers: { "Retry-After": String(gate.retry_after ?? 60) },
      })
    }
    try {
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

      const skippedHistoryResult = { success: true, skipped: true, points: 0 }
      const [ratesResult, cryptoResult, marketResult, fciResult, historyResult] = await Promise.all([
        shouldSyncRates
          ? syncExchangeRatesFromAPI({ syncRunId })
          : Promise.resolve(skippedRatesResult),
        shouldSyncCrypto
          ? syncCryptoPricesFromAPI(trackedCryptos, { syncRunId, coinMetaOverrides })
          : Promise.resolve(skippedCryptoResult),
        shouldSyncMarket
          ? syncMarketPricesFromAPI({ syncRunId })
          : Promise.resolve(skippedMarketResult),
        shouldSyncFci
          ? syncFciPricesFromAPI({ syncRunId })
          : Promise.resolve(skippedFciResult),
        shouldSyncHistory
          ? syncProviderMarketHistory({ retentionDays, coinIds: trackedCryptos })
          : Promise.resolve(skippedHistoryResult),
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
      if (shouldSyncHistory && historyResult.success && !historyResult.skipped) {
        settingsToUpsert.push({ key: "last_market_history_sync", value: now.toISOString() })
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
        marketHistory: historyResult,
        attempted: {
          exchangeRates: attemptedRatesSync,
          cryptoPrices: attemptedCryptoSync,
          marketPrices: attemptedMarketSync,
          fciPrices: attemptedFciSync,
        },
      })
    } finally {
      try {
        const { data: released, error } = await control.rpc("finish_price_sync", { p_token: syncRunId })
        if (error || released !== true) logSecurityEvent("sync_release_failed", { runId: syncRunId })
      } catch {
        logSecurityEvent("sync_release_failed", { runId: syncRunId })
      }
    }
  } catch {
    logSecurityEvent("sync_unexpected_failure")
    return NextResponse.json(
      {
        success: false,
        error: "No se pudo completar la sincronización",
      },
      { status: 500 },
    )
  }
}

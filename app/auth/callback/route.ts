import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { getSetting } from "@/lib/actions/settings"
import { syncExchangeRatesFromAPI } from "@/lib/actions/exchange-rates"
import { syncCryptoPricesFromAPI } from "@/lib/actions/crypto-prices"

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")
  const next = searchParams.get("next") ?? "/"

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      // Trigger auto-sync on successful login if enabled
      ;(async () => {
        try {
          const autoSyncEnabled = await getSetting("auto_sync_rates")
          if (autoSyncEnabled === "true") {
            // Sync both exchange rates and crypto prices in parallel
            await Promise.all([
              syncExchangeRatesFromAPI().catch((e) => console.error("Auto-sync exchange rates failed:", e)),
              syncCryptoPricesFromAPI().catch((e) => console.error("Auto-sync crypto prices failed:", e)),
            ])
          }
        } catch (error) {
          console.error("Auto-sync on login failed:", error)
        }
      })()

      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  return NextResponse.redirect(`${origin}/auth/error`)
}

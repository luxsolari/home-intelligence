# Exchange Rate Auto-Sync, Ordering, and Timezone Fixes

## Issues Fixed

### 1. Exchange Rate Row Ordering
**Problem**: Exchange rates in the history view were displayed in random order from the database.

**Solution**: Added consistent ordering for exchange rates. Rates now always display in this order:
1. USD Oficial
2. USD Crypto  
3. USD Tarjeta
4. USD MEP

**File Changed**: 
- `components/cotizaciones/exchange-rate-history.tsx` - Added sorting logic with `RATE_TYPE_ORDER` array

### 2. Auto-Sync Not Respecting Configured Frequency
**Problem**: Auto-sync was syncing every dashboard load without respecting the configured interval.

**Solution**: Created a dedicated API endpoint that:
- Checks if auto-sync is enabled
- Respects the configured refresh interval
- Only syncs if enough time has passed since the last sync
- Tracks the last sync time in settings (`last_exchange_rates_sync`)

**Files Changed**:
- `app/api/sync/exchange-rates/route.ts` - New sync endpoint
- `app/(dashboard)/page.tsx` - Updated to use background sync with interval checking
- `components/configuracion/settings-rates.tsx` - Improved setting descriptions

### 3. Future Dates in History (Timezone Bug) 🐛
**Problem**: Exchange rates were being recorded with tomorrow's date (e.g., "5 mar" when today is "4 mar").

**Root Cause**: Code was using `.toISOString().split("T")[0]` to get the current date, which converts to UTC. In Argentina (UTC-3), when it's March 4 locally, it's already March 5 in UTC.

**Solution**: Created a utility function `toLocalDateString()` that converts dates using the local timezone instead of UTC. Applied fix to all date-only fields:
- Exchange rate `recorded_at`
- Asset `last_updated`
- CSV import transaction dates
- CSV export filename date

**Files Changed**:
- `lib/utils.ts` - Added `toLocalDateString()` utility function
- `lib/actions/exchange-rates.ts` - Use local date instead of UTC
- `lib/actions/import.ts` - Use local date for parsed transaction dates
- `components/activos/asset-form.tsx` - Use local date for asset updates
- `app/api/export/route.ts` - Use local date for export filename

## Implementation Details

### New Utility Function
```typescript
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}
```

This function:
- Takes the Date object's local components (year, month, day)
- Formats them as YYYY-MM-DD
- Never converts to UTC, avoiding off-by-one timezone errors

## How Auto-Sync Works Now

1. User enables "Auto-sincronizar cotizaciones" in settings
2. User sets "Frecuencia de actualización automática" (e.g., every 5 minutes)
3. When dashboard loads:
   - Check if last sync time is stored in `last_exchange_rates_sync` setting
   - If no record exists OR configured interval minutes have passed since last sync:
     - Trigger a background fetch to `/api/sync/exchange-rates`
   - If not enough time has passed, skip sync
4. Sync endpoint:
   - Validates auto-sync is enabled
   - Checks interval again (double-check)
   - Calls `syncExchangeRatesFromAPI()` to fetch from dolarapi.com
   - Records date using local timezone
   - Updates `last_exchange_rates_sync` timestamp
   - Returns success/error status

## Testing the Fixes

### Test Auto-Sync Interval
1. Enable auto-sync in settings
2. Set interval to 1 minute
3. Load dashboard - rates should sync
4. Wait 30 seconds and reload dashboard - should skip sync (not enough time)
5. Wait another 30+ seconds (total 1+ minute) - should sync again

### Test Exchange Rate Ordering
1. Go to Cotizaciones page
2. Verify rates in history are always in this order: Oficial, Crypto, Tarjeta, MEP
3. Rates should maintain same order in each row

### Test Exchange Rate Dates
1. Look at the exchange rate history
2. Verify the dated rows show today's date, not tomorrow's
3. Manually add exchange rates and check the `recorded_at` field is today
4. Import transactions with dates and verify they are recorded with the correct local date

### Monitor Sync Status
1. Check browser console for network requests to `/api/sync/exchange-rates`
2. Check browser console for "Too soon to sync" messages
3. Verify `last_exchange_rates_sync` setting is updated after successful sync

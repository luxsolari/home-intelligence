# Sync and History Rework Plan (Strict Execution)

Date: 2026-03-05
Branch: `feature/exchange-rates-fixes-enhancements`

## Goals

1. Remove daily uniqueness constraints so multiple snapshots can be saved the same day.
2. Make history authoritative by save timestamp (`created_at`) and optionally `sync_run_id`.
3. Centralize sync orchestration in API endpoints (no render-time or auth callback side-effects).
4. Ensure auto-sync creates timestamped rows for both dolar and crypto consistently.

## Findings Driving This Rework

1. `exchange_rates` still enforces daily uniqueness with `UNIQUE(rate_type, recorded_at)`.
2. Login callback sync is fire-and-forget and can race with redirect.
3. Dashboard sync currently runs as a side effect during server render.
4. Crypto and dolar auto-sync timing are not fully unified.

## Rollout Order (must follow)

1. DB migrations first.
2. New sync endpoints and shared orchestration.
3. Replace UI-triggered sync calls to use orchestration endpoint.
4. Remove legacy render/login sync side effects.
5. Validate behavior with timestamped history snapshots.

## Step 1: DB Migrations

1. Create and run migration to drop exchange-rate daily uniqueness and add history indexes.
2. Create and run migration to add `sync_run_id` to both tables for strict snapshot grouping.

## Step 2: Orchestration Endpoints

1. Add `POST /api/sync/exchange-rates`.
2. Add `POST /api/sync/crypto-prices`.
3. Add `POST /api/sync/all-prices`:
: Generates one `sync_run_id` and syncs both sets.
: Applies interval checks via settings keys.

## Step 3: Data Actions

1. Ensure insert-only history writes.
2. Persist `sync_run_id` where available.
3. Keep `recorded_at` as date and `created_at` as timestamp authority.

## Step 4: UI Integration

1. `Sincronizar y guardar` should call `/api/sync/all-prices`.
2. Dashboard load should trigger `/api/sync/all-prices` non-blocking if due.
3. Remove auth callback auto-sync side effects.

## Step 5: Validation Checklist

1. Multiple saves on same day create multiple history snapshots.
2. Dolar and crypto snapshots are visible with date+time.
3. Auto-sync updates both dolar and crypto history on schedule.
4. No hidden side-effect sync paths remain.

## Manual Intervention Gates

1. After creating migrations, pause and ask user to run SQL in Supabase.
2. Do not continue code that depends on new DB columns/constraints before confirmation.

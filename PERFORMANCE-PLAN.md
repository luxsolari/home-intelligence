# Performance improvement plan

Working branch: `feature/performance-improvements`

This file is the working checklist for the performance pass. Update the
status and evidence here as each phase moves. Keep changes small and verify
each step before marking it complete.

## Baseline (2026-12-23, commit `bc1f87c`)

- Production build compiled and emitted route diagnostics.
- No runtime DB timings existed at baseline; local Supabase and Next were
  not running.
- Route first-load JS (gzip over emitted chunks):
  - `/auth/*`, `/about`: ~173 KB
  - `/`: ~244 KB
  - `/transacciones`: ~286 KB
  - `/perfil`: ~329 KB
  - `/suscripciones`: ~377 KB
  - `/activos`: ~411 KB
  - `/activos/[id]`: ~431 KB
- `recharts` is statically imported on `/activos`, `/activos/[id]`, and
  `/suscripciones` through a 385 KB raw / 100.5 KB gzip shared chunk.
- `/perfil` carries an extra 241 KB raw / 65.8 KB gzip chunk for
  profile-only dependencies.
- Unused Zilla Slab font: 6 preloaded WOFF2 files, 104,572 bytes per route.
- Backdrop WebPs: 415,904 and 425,682 bytes, served with
  `images.unoptimized: true`.
- Known hot paths:
  - Dashboard layout/page settings fan-out: up to ~24 settings queries per
    render because `getSetting` is uncached and reads user then global rows.
  - Dashboard history reads: `getExchangeRateHistory(5000)` and
    `getCryptoPriceHistory(5000)`.
  - Unbounded table reads: `getLatestExchangeRates`,
    `getLatestCryptoPrices`, `getTrackedCryptoOptions`.
  - Transacciones large-amount averages load all expense rows in 3/6/12
    month windows into server memory.
  - `balance_page_snapshot` repeats scans, computes unused 3-year report
    data on the dashboard, and nests `investment_read_snapshot`.
  - Dashboard provider sparklines run sequentially per tracked coin on the
    render path.
  - Dashboard `AutoRefresh` defaults to 30 seconds on every route.
  - Header fetches `/api/notifications` on every page mount even when the
    popover is closed; notification labels can N+1.

## Phase 0 - Measure before changing

Status: complete locally; hosted query statistics blocked by missing project link/credentials.

Environment: local Supabase started from its saved backup (3 users, 6 accounts,
273 transactions, 56 exchange rates, 6 crypto prices) and `pnpm start` on the
existing production build. Requests authenticated as the local `ana@ejemplo.com`
admin. Local-only test password was rotated for the measurement; no hosted
system was touched.

### Warm route timings (ms, 12 requests each; cold is first request after start)

| Route | Cold total | TTFB p50 / p95 | Total p50 / p95 |
|---|---:|---:|---:|
| `/` | 1550 | 304 / 330 | 308 / 335 |
| `/balances` | 147 | 127 / 131 | 130 / 134 |
| `/transacciones` | 442 | 411 / 417 | 417 / 423 |
| `/activos` | 78 | 48 / 51 | 50 / 53 |
| `/activos/[id]` | 68 | 53 / 58 | 55 / 60 |
| `/suscripciones` | 38 | 21 / 22 | 23 / 24 |
| `/perfil` | 29 | 16 / 16 | 17 / 18 |
| `/api/notifications` | 53 | 24 / 28 | 24 / 28 |

The dashboard cold request includes provider sparkline fetches; subsequent
requests hit Next's fetch cache. Route-level DB work still repeats on every
request.

### Database timing per single authenticated request (`pg_stat_statements`)

| Route | PostgREST requests* | Total DB exec | Largest statements |
|---|---:|---:|---|
| `/` | 34 | 467 ms | transaction list 224.6 ms; `balance_page_snapshot` 195.9 ms; `partial_balance_diagnostics` 41.6 ms |
| `/balances` | 10 | 106 ms | `balance_page_snapshot` 105.0 ms |
| `/transacciones` | 22 | 372 ms | transaction list 200.2 ms; period diagnostics 77.1 ms; balance diagnostics 62.4 ms; day-end snapshot 24.4 ms |
| `/activos` | 15 | 50 ms | `investment_read_snapshot` 25.5 ms; valuation history 21.3 ms |
| `/activos/[id]` | 19 | 33 ms | `investment_read_snapshot` 27.7 ms |
| `/suscripciones` | 14 | 3 ms | latest exchange rates 1.2 ms |
| `/perfil` | 9 | 1 ms | settings queries |
| `/api/notifications` | 8 | 2 ms | settings/subscriptions/exchange rate/month transactions |

*PostgREST requests counted from the per-request `set_config` call. This
confirms the static finding that the dashboard issues dozens of separate API
round trips, even though the raw DB time for fast queries is small.

### EXPLAIN (ANALYZE, BUFFERS) and plan findings

- `balance_page_snapshot(NULL, NULL, false, true)`: 179.0 ms direct run
  (6,499 shared buffers); nested auto-explain run showed 87.3 ms for the inner
  query and 108.0 ms total. It also drove the nested investment read work.
- `investment_read_snapshot(false, NULL, false)`: 33.9 ms (3,132 buffers).
- `partial_balance_diagnostics(NULL, NULL, false)`: 81.9 ms, 24 rows
  (2,693 buffers).
- `partial_period_diagnostics(NULL, NULL, false)`: 66.3 ms, 0 rows.
- `account_statement_snapshot(investment account, Nov 2026)`: 27.7 ms.
- The 5-row dashboard transaction query (`getTransactions({limit:5})`)
  measured 203.3 ms in `EXPLAIN ANALYZE`: PostgREST joins and evaluates
  `transaction_fx_projection` for all 264 matching rows before the top-N sort
  (11,395 shared buffers). The projection function alone took ~0.74 ms per row.
  A matching order/filter index should let the query stop at 5 rows; this is a
  Phase 2 item.
- Each `transaction_fx_projection` invocation also showed ~33 shared buffers
  per row, so the per-row cost compounds with transaction volume.

Hosted query statistics/logs: `supabase status` reports `linked_project: null`,
no Supabase access token is present, and `.vercel/project.json` is absent.
Capture from hosted later after linking or supplying credentials.

- [x] Start a seeded local Supabase and production build.
- [x] Capture p50/p95 TTFB for `/`, `/balances`, `/transacciones`, `/activos`,
      `/activos/[id]`, `/suscripciones`, `/perfil`, and `/api/notifications`.
- [x] Pull local query statistics (`pg_stat_statements`); hosted logs remain
      blocked by missing link/credentials.
- [x] Run `EXPLAIN (ANALYZE, BUFFERS)` on the five RPCs and the transaction
      list query with a realistic seeded dataset.
- [x] Record the route bundle diagnostics baseline: `pnpm perf:bundle`
      (`scripts/report-bundle-stats.mjs`) reproduces the baseline table above.

## Phase 1 - Low-risk quick wins

Status: complete except provider-sparkline Suspense/sync move, carried to Phase 3.

Post-Phase-1 verification (2026-12-23):

- `pnpm test`: 107 files / 883 tests passed; `pnpm typecheck`, `pnpm lint`
  (existing navigation warning), `pnpm build` and `pnpm perf:bundle` passed.
- First-load JS (gzip): `/activos/[id]` 431 KB -> 327 KB, `/activos` 411 -> 308 KB,
  `/suscripciones` 377 -> 277 KB, `/perfil` 329 -> 236 KB.
- Dashboard PostgREST requests: 34 -> 11. `dashboard_market_history` RPC 4.4 ms.
  Warm `/` TTFB p50 299 ms; remaining DB time is dominated by the transaction
  list (~239 ms) and `balance_page_snapshot` (~201 ms), both Phase 2 targets.
- Runtime remeasure remaining routes: `/balances` 132 ms p50, `/transacciones`
  429 ms p50, `/activos` 47 ms, `/activos/[id]` 53 ms, `/suscripciones` 17 ms,
  `/perfil` 13 ms, `/api/notifications` 25 ms.

- [x] Remove `Zilla_Slab` from `app/layout.tsx` and drop the unused
      `--font-serif` token unless a design use is confirmed.
- [x] Resize/recompress both backdrop WebPs or restore responsive image
      optimization for them. (1920x1080 WebP q60: 100,298 / 106,716 bytes,
      down from 425,682 / 415,904; removed non-critical `priority`.)
- [x] Make settings reads request-cached and batched:
  - `react.cache` around `getAllSettings`/`getSettingsMap`/`getHouseholdTimezone`;
  - load global settings and user overrides in parallel or one RPC;
  - replace dashboard `getSetting` calls with one settings map.
  (`loadSettingsState` now loads globals + user overrides in parallel once
  per request; dashboard reads one map instead of 8 keys.)
- [x] Replace unbounded latest/history reads with SQL `DISTINCT ON` or
      bounded snapshot RPCs; return sampled sparkline points instead of
      5,000-row histories. (`latest_exchange_rates`, `latest_crypto_prices`,
      `dashboard_market_history`; local RPC measured 6.2 ms / 1,767 buffers
      and returns 30-day exchange representatives plus sampled crypto
      points.)
- [x] Parallelize independent awaits on the dashboard: top transactions,
      milestones, missing live prices, and provider sparklines. (Milestone
      queries, exchange-provider fetch, and crypto live/provider fallback now
      run in parallel; top transactions remains snapshot-dependent and moves
      into the Phase 2 snapshot work.)
- [ ] Move provider sparkline fetching off the blocking path with Suspense,
      client SWR, or the scheduled sync/database path; use bounded
      concurrency if kept server-side. (Bounded to 2 concurrent CoinGecko
      workers and exchange fetch starts with the initial batch; Suspense /
      sync move remains for Phase 3.)
- [x] Dynamic-import `ValuationChart`, `SubscriptionProjectionChart`, the
      profile avatar cropper/browser Supabase client, and heavy form dialog
      bodies. (`ValuationChart` and `SubscriptionProjectionChart` are split
      into client chunks with fallbacks; avatar cropper and browser Supabase
      client load on demand. Remaining form-dialog splitting continues in
      Phase 3.)
- [x] Raise or scope the `AutoRefresh` default; set `refreshWhenHidden:
      false` on the SWR pollers; consider pausing while dialogs are open.
      (Default now 60 s and settings UI default updated accordingly; refresh
      skips while a dialog is open; both SWR pollers respect tab visibility.)
- [x] Defer `/api/notifications` until the popover opens (or return a
      lightweight count) and batch resource-label lookups. (Kept the initial
      badge fetch to avoid hiding the badge; batched resource labels with
      `.in(...)` and parallelized subscription/rate/balance reads instead.)
- [x] Parallelize `getDataStats` counts and batch `upsertSettingsAdmin`
      writes. (All count queries run in one `Promise.all`; sync state writes
      use one upsert on `key`.)

## Phase 2 - SQL and data-access changes

Status: complete.

Post-Phase-2 verification (2026-12-23):

- Migration `20261223020000_performance_indexes_and_reads.sql` applied on the
  local stack and replayed from scratch in an isolated PostgreSQL 17 container
  (47 migrations). `scripts/test_balance_ledger.py` passed 15 tests;
  `scripts/test_household_timezone_consistency.py` passed 71 tests.
- Runtime after Phase 2 (warm TTFB p50, 12 requests): `/` 111 ms (from 304 at
  baseline; DB exec 77.8 ms from 467 ms, PostgREST requests 11 from 34),
  `/balances` 77 ms (from 127; 4 requests from 10, 54.3 ms DB), `/transacciones`
  104 ms (from 411; 12 requests from 22, 58.3 ms DB), `/activos` 40 ms,
  `/activos/[id]` 25 ms (from 53), `/suscripciones` 17 ms, `/perfil` 12 ms,
  `/api/notifications` 23 ms.
- Dashboard transaction list query: 0.58 ms / 174 buffers (from 203 ms /
  11,395 buffers). Select RLS policies now use `TO authenticated USING (true)`
  so planner estimates no longer collapse to one row; the restrictive
  `require_active_profile` policy remains in force and anon still reads zero rows.
- RPCs after timezone-clock and future-review fixes: `balance_page_snapshot`
  ~66 ms (from ~100 ms warm / 179 ms direct), `investment_read_snapshot` 6.2 ms
  (from 33.9 ms), partial diagnostics 9.4 / 6.0 ms (from 81.9 / 66.3 ms),
  `account_statement_snapshot` 9.4 ms (from 27.7 ms), and
  `large_expense_window_averages` 1.1 ms with materialized bounds.
- Rejected after measurement: skipping the 3-year report CTEs on the dashboard
  saved only ~2 ms; a new RPC just to parallelize the 0.5 ms top-transactions
  query was not justified; trigram indexes remain unjustified at current data
  size.

- [x] Split `balance_page_snapshot` so dashboard renders skip unused
      3-year report CTEs, avoid the nested `investment_read_snapshot`
      call, and combine optional diagnostics where feasible. (Report CTEs
      measured ~2 ms and were left intact; nested investment snapshot was
      replaced with a direct future-review check and timezone catalog scans
      were removed.)
- [x] Include top transactions in the dashboard snapshot/RPC path so the
      dashboard does not issue a second dependent query after the snapshot.
      (Measured at 0.5 ms; rejected adding a new RPC/API contract for that
      saving.)
- [x] Replace the JS large-amount window scan with one SQL aggregate RPC.
      (`large_expense_window_averages`, 1.1 ms with materialized bounds.)
- [x] Consolidate category reads on investment pages and parallelize
      independent account-detail queries.
- [x] Add reviewed indexes in new migrations:
  - `transactions` projected/date/order or partial equivalent;
  - expense/date or amount index for large-amount/top queries;
  - trigram indexes for transaction search if plans justify them (deferred;
    not justified at current household scale);
  - composite partial indexes for unread resolved
    `pending_edits`/`pending_deletions`;
  - `investment_movements (account_id, movement_date DESC)`.
  Also added account/date and destination/date indexes for statements and
  detail lists.
- [x] Rework `account_statement_snapshot` so account/date filtering happens
  before transaction materialization. (Verified 9.4 ms locally with the
  account/date indexes and trigger-maintained household clock; shared
  demo/blog SQL remains out-of-band only.)
- [x] Verify parity with focused SQL/RPC tests and the existing balance and
      investment regression suites. `pnpm test`: 107 files / 883 tests passed;
      `pnpm typecheck`, `pnpm lint`, `pnpm build` passed.

## Phase 3 - Architectural follow-ups

Status: complete.

Post-Phase-3 verification (2026-12-23):

- Market sparkline rendering moved into an async `MarketSection` behind a
  `<Suspense>` boundary. On a cold production server request, `/` TTFB was
  275 ms while total response time was 538 ms; warm p50 remained ~113 ms.
  The dashboard shell no longer waits for CoinGecko/dolarapi before flushing.
- Provider history now persists in `public.market_history_points` through
  `syncProviderMarketHistory`, refreshed at most once per household day
  (manual force refreshes it), with `market_history_retention_days`
  configurable from Ajustes → Cotizaciones (30/90/180/365, default 90,
  clamped 7–365) and old points pruned on sync. Dashboard RPC
  `provider_market_sparklines` reads stored points; local forced sync
  stored 806 points across 4 exchange and 5 crypto series in 984 ms.
- Replaced dialog code-splitting with native `React.lazy` + `Suspense` and
  interaction prefetch for `TransactionDetailsModal` and
  `HistoryCorrectionDialog`, preserving click behavior without requiring
  `next/dynamic` in the esbuild browser stubs. `/activos/[id]` dropped from
  327 to 315 KB gzip and `/transacciones` from 287 to 285 KB.
- `pnpm test`: 109 files / 888 tests passed; `pnpm typecheck`, `pnpm lint`
  (existing navigation warning), and `pnpm build` passed. Fresh migration
  replay: 48 migrations, 71 isolated PostgreSQL tests passed.
- Caching decision: keep per-request CSP nonce and `private, no-store` for
  authenticated routes; no public-route caching change was made.

- [x] Stream the dashboard with Suspense around market sparklines, top
      transactions, and secondary widgets. (Market panels stream behind
      Suspense with a skeleton; other widgets are synchronous and already
      render in the shell.)
- [x] Move third-party market history retrieval into the sync path and read
      sparklines from stored snapshots. (Bounded provider history table,
      configurable retention, daily sync gate, stored-snapshot RPC; missing
      live current-price fallback remains only for unsynced tracked coins.)
- [x] Re-evaluate caching for public routes versus authenticated routes;
      do not weaken the CSP nonce or `private, no-store` tradeoff without a
      deliberate decision. (Kept as-is deliberately for authenticated data
      and per-request CSP.)
- [x] Continue code-splitting long forms/dialogs; revisit list
      virtualization only if volume grows. (Native `React.lazy` + Suspense
      with interaction prefetch for transaction-details and
      history-correction dialogs; existing esbuild browser tests pass
      without stub changes.)

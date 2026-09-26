# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> **Note:** This is the developer-facing changelog. The public-facing in-app version lives in
> [`lib/changelog.ts`](lib/changelog.ts) and is displayed at `/about`.

---

## [Unreleased]

## [0.37.0] - 2026-09-26

### Added

- Las filas del historial de carteras ofrecen edición y eliminación para movimientos de efectivo, posiciones, swaps, movimientos entre carteras, revaluaciones e inversiones duales. Las transferencias comunes reutilizan el formulario de transacciones.
- El RPC `correct_investment_movement` aplica el cambio del movimiento y las posiciones o contratos vinculados en una transacción, registra valores anteriores y propuestos en `investment_history_corrections`, y admite aprobación desde `pending_edits`.

### Changed

- Las correcciones vinculadas a posiciones requieren el estado actual corregido de cada posición y una confirmación explícita. El cierre transitivo de operaciones posteriores por posición, swap, movimiento entre carteras y contrato dual se revisa y actualiza en la misma transacción; una operación posterior omitida o modificada desde que se abrió el formulario rechaza todo el cambio.
- El RPC rechaza valores numéricos especiales enviados directamente como texto, para que una llamada fuera del formulario no pueda registrar `NaN` o infinito en montos y posiciones.
- La eliminación de contratos duales con liquidaciones o ciclos posteriores requiere eliminar explícitamente esas filas desde el historial antes de retirar el bloqueo o liquidación anterior; no hay borrado en cascada desde el editor.
- La captura base del demo incorpora la nueva tabla de auditoría; al instalar el esquema en el proyecto compartido con el blog, se debe reinstalar la función de captura y volver a capturar una base limpia antes de publicar la interfaz.

## [0.36.1] - 2026-09-26

### Fixed

- El proxy actualiza una sesión Supabase vencida una vez antes del render y entrega las nuevas cookies a los componentes del servidor y al navegador; los layouts siguen resolviendo la autorización. Las lecturas de preferencias comparten el usuario memorizado por petición para reducir llamadas redundantes a Auth.
- Las cotizaciones de inversiones ya no convierten ARS a USD con un valor inventado de $1 tras una consulta fallida o sin tasas válidas. El resumen muestra un estado temporal con reintento cuando falta una lectura financiera crítica, y los snapshots del sistema consultan cotizaciones con el cliente administrativo.

## [0.36.0] - 2026-09-26

### Added

- Los formularios que eligen cuentas para registrar dinero muestran el saldo actual de la cuenta o el efectivo disponible de la cartera, con la moneda correspondiente. Las proyecciones muestran el saldo real actual como referencia.

### Changed

- Documented that the public demo and photography blog share a Supabase project, including the migration and release impact.

### Fixed

- Al editar una cartera, los campos de efectivo inicial ahora cargan el movimiento inicial registrado en vez del efectivo actual, que incluye movimientos posteriores.
- El formulario de transacciones apila tipo y categoría en teléfonos para evitar el desplazamiento horizontal del diálogo.

## [0.35.1] - 2026-09-24

### Security

- Los RPC internos del módulo de inversiones ya no aceptan llamadas anónimas; las funciones auxiliares quedan restringidas a sus RPC autorizados.

### Changed
- Compacted older `JOURNAL.md` entries into one-line historical summaries while keeping the latest 15 detailed.

### Fixed
- Las eliminaciones propias de posiciones, contratos duales cerrados y carteras de inversión ahora resuelven `member_permissions`: `allow` habilita el borrado directo, `request` conserva la aprobación y `block` rechaza la acción.
- El borrado de una cartera limpia en una sola transacción sus transferencias, movimientos, contratos y posiciones; la conciliación inicial sigue eliminándose desde el trigger de la cuenta.

## [0.35.0] - 2026-09-24

### Changed
- Los botones interactivos muestran un indicador giratorio centrado y bloquean pulsaciones repetidas al activarse. El indicador conserva el tamaño del control: aparece brevemente en acciones instantáneas y permanece hasta que terminan las operaciones asíncronas. Gira también cuando el sistema tiene activado movimiento reducido.
- **`docs/TECHNICAL_DEBT.md` now opens with a status board.** Seven entries and ~700 lines with no index: the state of the board was only readable by scanning every heading. The table gives each entry its status and its named fix, and states what *RESOLVED* means in this document — behaviour fixed **and** verified with the evidence in the entry, not merely merged.
- **TD-006's heading contradicted its own body and is corrected.** It read "one live and unmitigated"; the blog write vector was closed in three layers on 2026-09-22 and the body already recorded that. It now reads "sharing unchanged, both exposures bounded", with a note saying what changed and when, because a heading is what someone scanning actually reads. The entry stays open: one project is still one auth realm.
- **TD-007 now names a fix per item** instead of closing on a paragraph of "when to pick this up". Four fixes, each written to be picked up without re-deriving the reasoning: build `reactivateUser` (with the `getAllProfiles` filter named as the blocker to hit first); the burned address is subsumed by that rather than fixed separately; the retained email is held pending a decision because scrubbing it *conflicts* with reactivation; the avatar file is a Storage API call with no conflict attached, flagged to do alongside reactivation since a public bucket plus a delete-incapable code path makes the first such deactivation permanent; and the signup error gets its own message, better still caught at invite-mint time.

## [0.34.0] - 2026-09-23

### Added
- **A demo account can no longer change its own password or email address** (`supabase/demo/01-restrict-demo-account.sql`). `changePassword` only requires the current password, and the demo prints its own credentials on the login page — so any visitor could set a new one and lock out every visitor after them, permanently: the hourly restore covers `public` tables plus `profiles`, and `auth.users` is outside the baseline on purpose, so nothing would have undone it. Enforcement is a `BEFORE UPDATE` trigger on `auth.users` rather than a check in the server action, because a visitor holding a session also holds a JWT and GoTrue's `PUT /auth/v1/user` never reaches this application. Scoped narrowly, since that `auth.users` is shared with the photography blog and the owner's own account lives in it: the trigger raises only on a real change (`IS DISTINCT FROM`) to `encrypted_password` or `email` for an address in the new `demo_account_emails()`, so sign-in bookkeeping and every non-demo account pass through untouched. Verified by exercising six cases against a scratch table carrying the same trigger, then five against live `auth.users` using no-op writes and a same-password rehash — attack blocked, sign-in bookkeeping allowed, owner account unaffected, operator hatch working, and both published credentials still verifying against `demo-1234` afterwards. `SET LOCAL demo.allow_credential_change = 'on'` opens it for one transaction, which is required rather than convenient: `supabase_auth_admin` owns `auth.users` and `postgres` is not a member, so `ALTER TABLE ... DISABLE TRIGGER` is unavailable and without a hatch those passwords could never be reset by anyone.
- **A member's own-record edits and deletions now pass RLS instead of bypassing it** (migration `20260922000002`). `can_modify_own(resource)` mirrors `resolveEditMode(scope="own")` — per-user override, then the global row, then a `request` default — so the database resolves a grant exactly as the application does. `createAdminClient()` is now reached only for genuine cross-user writes. Checked against the household's live configuration rather than assumed: two global rows set `own = 'request'`, one member holds `own = 'allow'` across five resources, and both resolve identically before and after. Projected transactions are deliberately wider (author, no grant needed) because `lib/actions/projected-transactions.ts` checks ownership and nothing else — requiring a grant there would have removed a capability every household has.
- **The public demo publishes two accounts instead of one read-only viewer**: `bruno@ejemplo.com` (member) and `clara@ejemplo.com` (viewer), both on `demo-1234`. A visitor can now create, edit and delete their own records and see the approval flow for anything belonging to someone else. `--demo` also seeds `member_permissions` — own `allow`, others `request`, categories `block`.
- `demo.baseline_drift()` and the hourly baseline restore are what make that safe, and the reason it was previously impossible is now gone: the deployment still needs **no service-role key**, because own-record writes no longer escalate.
- **The public demo now restores to a captured baseline every hour** (`supabase/demo/04-baseline-reset.sql`), replacing a reset that deleted rows by creator. The old rule was only exact while the published account owned nothing at baseline, and it could not restore anything a visitor deleted — deletion leaves nothing to match on. A baseline restore handles additions, edits and deletions under one rule, which is what lets a seeded persona be the visitor account: `bruno@ejemplo.com` authors 128 of the 287 seeded transactions, so "delete everything the visitor created" would have emptied the demo within the hour. Verified end to end against the live demo project: additions, edits, deletions, a cascading delete of an entire investment account, a profile rename and a role escalation, all reverted to **zero drift across 13 tables**.
- `demo.baseline_drift()` — answers "does the demo currently match its baseline" without running a reset, by comparing a per-table `md5` of `to_jsonb(row)` against the snapshot. It is the check the restore was verified with.
- The restore refuses rather than half-working: an **empty baseline raises** (a reset that cannot restore must not delete — precisely the old function's failure mode, which returned early with a `RAISE NOTICE` so that renaming its account would silently disarm the job), and so does a **schema change since capture**, since `jsonb_populate_recordset` fills a column added later with NULL and would either violate NOT NULL loudly or write a wrong value quietly.
- `docs/TECHNICAL_DEBT.md` **TD-006**: the public demo has no Supabase project of its own — it runs off the photography blog's project, whose `public` schema holds both applications' tables in one namespace. One project is one auth realm and one PostgREST, and every `SELECT` policy there is `auth.role() = 'authenticated'`, so any session can read any exposed table regardless of which app issued it. The shared *read* of demo data is accepted — it is fabricated and the demo exists to be looked at. What is **not** accepted, and is recorded as live and unmitigated, is that the demo's published credential is a valid session for the blog, whose `/admin` has no authorization check: `articles_insert_own` permits any authenticated author and nothing constrains `published`, while `articles_select_published` is granted to `{public}` — so a stranger can publish content that renders on the public site. Additive only (every update/delete policy is own-rows) and unexploited at time of writing. The entry carries the two-layer fix, and records why `demo_`-prefixed tables and a separate `demo` schema both fail to isolate anything — PostgREST serves what the caller names, and exposed schemas are project-level with the client choosing via `Accept-Profile`.
- **Ownership comments on the shared database.** All 29 tables in that `public` schema now carry an `OWNER:` comment naming the application they belong to, and both schema comments state the sharing, the JWT consequence and the two conditions that would make it urgent. This was the legible-separation benefit a schema move would have bought, at no cost and no risk: visible in Studio and to any `obj_description()` query instead of living in one session's memory.
- `docs/10-troubleshooting.md`: **"Remote migration versions not found in local migrations directory"**, and why the repair the CLI prints must not be run. The cause is usually a repository linked to the wrong project — `supabase/.temp/project-ref` is gitignored, so it drifts invisibly — in which case the "unknown" versions are another project's legitimate history. `migration repair --status reverted` would delete those rows while that project's schema stayed applied, and `db pull` would overwrite this repository's migrations with the other project's schema. The refusal is the guardrail working.
- **The household timezone can be changed after first-run setup (TD-005).** A `<Select>` over `COMMON_TIMEZONES` in Admin → Sistema → General, beside the household name, writing through the now-validating `upsertGlobalSetting`. Previously `setup-wizard.tsx` was the only component in the codebase that touched the setting, so a household that picked wrong at first run was stuck — which matters more since TD-002 and TD-003 made that setting decide the date on every rate, price and valuation snapshot. Changing it does not re-date existing rows, and the confirmation says so.
- `isValidTimeZone(value)` in `lib/date-utils.ts`, plus four tests — including one asserting that **every** value in `COMMON_TIMEZONES` is a zone the application can actually use, so a typo in the picker cannot offer a household something that throws.
- `docs/TECHNICAL_DEBT.md` **TD-005**: the household timezone cannot be changed after first-run setup. `setup-wizard.tsx` is the only component in the codebase that touches it, so a household that picks wrong is stuck — which matters more now that the setting decides the date on every rate, price and snapshot.
- `getDatePartsInTZ(date, timezone)` in `lib/date-utils.ts`, returning `{ year, month, day }` with **`month` 1-indexed** to match `parseDateOnly` and SQL rather than `Date#getMonth()`. It is non-nullable and throws on the unreachable parse failure: silently falling back to a wrong date is the bug class it exists to prevent.
- Rule 9 in `docs/14-date-handling-contract.md`, plus six regression tests. Unlike rule 8 this one is explicitly a **review rule, not a lint rule** — a bare `.getFullYear()` for a year number is legitimate in about twenty places, so no pattern flags it without drowning `pnpm lint:dates` in false positives.
- `docs/TECHNICAL_DEBT.md` **TD-004**: `user_timezone` is not validated as an IANA zone at the point of entry.
- Rule 8 in `docs/14-date-handling-contract.md`, and a `pnpm lint:dates` check for it: composing a date-only value from the runtime timezone now fails lint. The pattern is anchored on the `` getFullYear()}-${ `` shape so it catches date-string composition without flagging legitimate uses like `Date.UTC(d.getFullYear(), …)`; it exempts `"use client"` files, where the browser's zone *is* the viewer's; and it honours an adjacent `date-contract-allow: <reason>` marker. Verified by reintroducing both shapes of the bug and watching each get rejected.
- Four regression tests pinning the 21:00–midnight rollover, runtime independence, a DST-observing zone across a transition where the zone's midnight shifts from 05:00Z to 04:00Z, and the read-window arithmetic. `toLocalDateString()` had no test coverage at all while load-bearing at 8 sites.
- `docs/TECHNICAL_DEBT.md` **TD-003**: the same root cause survives at year and month granularity in six server-side locations, plus three server-side `daysUntilDateOnly()` calls in `notifications.ts` that resolve "today" in the runtime zone. Split out deliberately — those shift a default year or a notification threshold, not what is written to a financial table.
- `docs/TECHNICAL_DEBT.md` **TD-002**, found while reading `lib/12-auto-sync-fixes.md` before deleting it. The `toLocalDateString()` helper it describes is still live at 8 call sites, and it composes a date from `getFullYear()`/`getMonth()`/`getDate()` — the *runtime's* timezone, not the configured `user_timezone`. Correct on a dev laptop in Argentina, wrong on Vercel, where Node runs in UTC: between 21:00 and midnight Argentine time it writes tomorrow's date into four `DATE NOT NULL` columns. Migration `20230101000018_cleanup_future_dated_rates.sql` already deletes rows `WHERE recorded_at > CURRENT_DATE`, calling it "timezone bug cleanup" — a cleanup exists for the rows this helper produces. Not fixed here: it changes what is written to four financial tables and shifts two read windows, so it wants its own change with regression tests.

### Changed
- **Deactivating a member now states its two permanent consequences before you confirm.** The dialog already said "No se puede deshacer" as a trailing clause and said nothing at all about the email address. It now carries a set-apart warning: the account cannot be reactivated, and the member's address is occupied for good — if they return they have to be invited under a different address, come back as a new member, and their earlier records stay under the anonymous identifier. The success toast repeats the address consequence once it has happened. This is disclosure, not a fix; the behaviour is unchanged and tracked in TD-007. An admin re-inviting a departed member at their original address otherwise gets *"No se pudo crear la cuenta. Probá de nuevo."* — advice that can never succeed — while the invite silently returns to `pending` and the real reason stays in a server log.
- **TD-001 is closed.** The soft-delete work merged in #141 had never been exercised against a running app, and that check was the gate on `develop` reaching `main`. Both checks now have results. Deactivation works end to end on a local stack: the member is rejected at login, their records keep their own attribution under the anonymised `Miembro <id4>` label instead of collapsing into the "Usuario Eliminado" placeholder, and net worth is identical before and after — which is the proof that nothing changed hands. The first-user promotion check was verified by reproducing a signup as the `auth.users` insert it actually is, inside a rolled-back transaction, with the project confirmed clean afterwards: a new account gets its invited role, not admin.
- **One claim in TD-001 was wrong and is corrected rather than quietly edited away.** The entry said excluding deactivated profiles from the first-user check stops deactivation from making the next signup an admin. It does the opposite — `is_first_user` is `NOT EXISTS(real, active profile)`, so excluding deactivated rows shrinks that set. Measured in the running trigger: with every real profile deactivated the next signup comes out `admin`, where the pre-change clause gave `viewer`. The behaviour is still safe, but because `deactivateUser` refuses self-deactivation, so the acting admin always survives and that state is unreachable through the app. The guard is in the server action, not the SQL.
- `docs/TECHNICAL_DEBT.md` **TD-007**: exercising TD-001 surfaced three things it had not anticipated, sharing one root — the retained `auth.users` row keeps its email. There is no reactivation path anywhere (`ban_duration` appears once in the codebase, and `getAllProfiles` filters deactivated members out, so the admin page cannot even list one); a departed member's address is burned for good, since GoTrue enforces email uniqueness and deleting the row would cascade the profile away with the attribution TD-001 exists to preserve; and the PII scrub is narrower than the entry reads — `auth.users.email` is retained indefinitely and the avatar *file* is never removed from storage, only its URL cleared. Reactivation is recorded as the right feature and deferred; freeing the address is explicitly **not** offered as a preference, because that would make "does attribution survive" a setting nobody remembers choosing.
- `AGENTS.md` described `pnpm seed:demo` as local-only and "refuses non-localhost". It has a narrow `--demo --remote` path for the hosted demo, guarded so the one thing it must never do stays impossible: a hosted target needs `--remote` named explicitly, must have no accounts yet, and `--reset` is refused against remote outright. Both mentions now say so, since the old wording would have sent a reader looking for a script that does not exist.
- **Deleting a member is now deactivating one (TD-001).** A hard delete used to overwrite `created_by`/`updated_by` in place, reassigning every record to the "Usuario Eliminado" placeholder — collapsing all departed members into one identity and destroying attribution irreversibly. `deactivateUser` now bans the auth user (leaving `auth.users` untouched, so the primary-key FK stays valid with no schema surgery), marks the profile `deleted_at`/`deleted_by`, scrubs the name to a stable opaque `Miembro <id4>` label, and **reassigns nothing** — so `created_by` keeps pointing at the real person. This is the foundation an admin audit panel needs. The confirmation dialog and toast now describe what actually happens; the old copy claimed the member's data was deleted, which was never true. The migration is applied and schema-verified on **both** Supabase projects (production and the public demo), and the flow itself has since been exercised — see the TD-001 close-out entry above. See TD-001 in `docs/TECHNICAL_DEBT.md`.
- `docs/14-date-handling-contract.md` now states that display and recording read `user_timezone` differently on purpose: the dashboard layout feeds `TimezoneProvider` from the per-user-override-merged read, so each member sees timestamps in their own zone, while date-only writes use the global value only, so one household-global price cannot be stamped with two different dates.
- `docs/14-date-handling-contract.md` said the timezone is "Set via Configuración → General". No such control exists — corrected, and the gap recorded as TD-005.
- `AGENTS.md` records where Claude Code's fallback is toggled (`/config`), since an agent that starts with no project instructions loaded will have hit that switch.
- `AGENTS.md`'s `## Project Structure` block is trimmed from a 61-line transcription of the tree to 11 lines of top-level orientation. The long version had already drifted — it omitted `app/about/` (the in-app changelog route) and the whole of `public/` — and the pruned lint check could not have caught either, since both are directories. What it lost is filenames, the most drift-prone and least useful part; the behavioural guidance it carried was already stated elsewhere in the file, except `cn()`, which moved into the Styling conventions where it belongs. Every path the new block names was verified present on disk.
- `pnpm typecheck` is now `next typegen && tsc --noEmit`. On a fresh clone it used to fail with two `TS2307` errors on the `*.webp` imports in `components/layout/site-backdrop.tsx`, which were never wrong: `next-env.d.ts` declares those image modules, Next generates it, `.gitignore` ignores it, and `tsconfig.json` includes it — so it does not exist until something generates it. `next typegen` does that in ~0.3s without a full build, against ~9.5s for the previous workaround of running `pnpm build` first. `AGENTS.md` records the failure mode so the next reader does not go hunting a bug in the component.

### Fixed
- **The demo's login page advertised credentials that did not work.** `lib/demo.ts` publishes Bruno and Clara the moment the code deploys, but the already-seeded demo project still had them on the unguessable household password — `scripts/seed-demo.mjs` only governs a *fresh* seed. Their passwords are now set on the demo project, verified by re-hashing the candidate against the stored hash (the same check GoTrue performs), and `supabase/demo/README.md` gains a "Migrating a demo that was already seeded" section so the next code-versus-data gap is a documented step rather than a login failure.
- **`deleteTransaction` used the service-role client unconditionally** — for admins as well as members — so any transaction deletion required a key that bypasses RLS on every table. It now uses the cookie-aware client, as does `updateTransaction` for own records, matching the project's own rule that `createAdminClient()` is for auth/admin ops only.
- **AGENTS.md described the RLS pattern wrongly in both halves.** It said "UPDATE (own records), DELETE (admin only)"; UPDATE was `is_admin()` on transactions, accounts and categories, and DELETE was `is_admin()` everywhere except `investment_movements`. The member role description ("CRUD own records") overstated it too — editing and deleting own records needs a `member_permissions` grant. Both rewritten to what the policies actually say, including the two documented exceptions (categories, and the investments module's RPC-based authorization).
- **The blog's `/admin` accepted any authenticated user** — and because that project's `auth.users` is shared with this demo, the demo's published credential was a valid session for it. Fixed in `luxsolari/luxsolari-is-a-dev`; the data-layer half (a `RESTRICTIVE` owner-only policy on all ten of its content tables) is applied and verified by JWT impersonation. See TD-006.
- **`01-restrict-demo-account.sql` is no longer optional**, and said so incorrectly. It was unnecessary while the published account was a viewer; Bruno is a member, so it is now the only thing preventing arbitrary avatar uploads into a bucket in a co-located project — storage being the one thing the hourly reset cannot undo.
- The retired `demo@ejemplo.com` account is removed, and the demo's admin (`ana@ejemplo.com`) is now **banned** on the demo project rather than merely holding an unrecorded password. The ban does not depend on the password having stayed secret, and the baseline restore does not touch `auth.users`, so it survives every reset.
- **The demo's hourly reset had not run since 2026-09-21 — 28 failures out of 29 recorded runs.** Its avatar cleanup did a direct `DELETE` on `storage.objects`, which Supabase forbids via `storage.protect_delete()` ("Use the Storage API instead"), and that one statement took the whole reset down every hour. Nothing surfaced it because nobody reads a cron log. The replacement does not attempt the delete at all: `pg_cron` cannot call the Storage API, so prevention is the control (the avatar policies already require `can_write()`, and `01-restrict-demo-account.sql` excludes the published account), the profile restore returns `avatar_url` to its baseline so a lingering object is unreferenced, and any that exist are reported as a `WARNING` rather than ignored.
- `supabase/demo/02-reset-job.sql` now **refuses to run** once `04` is installed. Re-applying it would have quietly replaced a working baseline restore with the creator-based delete that superseded it.
- `supabase/demo/README.md` claimed the three seeded personas need private passwords because the reset "would not restore a single row" if one of them deleted the household. A baseline restore removes that argument, so the reasoning is replaced with the three that survive it: `settings` is outside the managed set, an invite redeemed inside the window creates an `auth.users` row the reset reports rather than deletes, and a restore is not a substitute for authorization.
- **`user_timezone` was not validated as an IANA zone on the way in (TD-004).** The first-run schema was `z.string().trim().min(1).max(64)`, so `"hello world"` was storable, and `Intl` throws `RangeError` on an unknown zone. The real gap was not the wizard — that already offers a `<Select>` over 13 curated zones — but the four generic `upsert*` settings actions, which take an arbitrary `(key, value)`; **Server Actions are network-callable**, so `upsertSetting("user_timezone", "hello world")` was open. A new `isValidTimeZone()` now guards all three boundaries: the schema, the four writes, and `getHouseholdTimezone()`'s read. The read guard is kept rather than replaced, because rows stored before the validation existed are not covered by an input-side check.
- **Year, month and "today" were read from the server's timezone in six server-side locations (TD-003).** The coarser-granularity survivor of TD-002: `new Date().getFullYear()` / `.getMonth()` read the runtime's zone, so in UTC the last three hours of every month already belonged to the next one — the projections page defaulted to the wrong month, the balances page and the top-transactions route to the wrong year on 31 December, and notification thresholds shifted by a day for three hours each evening. All six now resolve through a new `getDatePartsInTZ(date, timezone)` with `getHouseholdTimezone()`. `buildSubscriptionProjection()` takes the timezone as a **required** argument, since an optional one that silently moves which month a projection starts in is the same footgun; `daysUntilDateOnly()` takes it as optional, because its callers are dominated by client components where the browser's zone is the viewer's own.
- **`daysUntilDateOnly()` could be a day out in a DST-observing zone.** It subtracted two *local* midnights and took the ceiling, and local midnight to local midnight is 23 or 25 hours across a transition. Measured in New York with "today" as 31 October 2026, it reported **3** days to 2 November instead of 2. The difference is now taken between two `Date.UTC` midnights, which is always a whole number. Buenos Aires never hit this — it has no DST — but the function runs in client components, so any viewer in a DST zone would have.
- **A bad `user_timezone` would have thrown across the whole application.** The first-run schema validates it as `z.string().min(1).max(64)`, so `"hello world"` is storable, and `Intl` throws `RangeError` on an invalid zone. Since TD-002 and TD-003 nearly every date-only value resolves through that setting. `getHouseholdTimezone()` now probes the stored value and falls back to the default with a logged error, so a household sees Buenos Aires dates rather than an error page. Input-side validation is recorded as TD-004.
- **Date-only values were resolved in the server's timezone rather than the household's (TD-002).** `toLocalDateString()` composed `YYYY-MM-DD` from `getFullYear()`/`getMonth()`/`getDate()`, which read whatever zone the process ran in. On Vercel that is UTC, so between 21:00 and midnight Argentine time it stamped **tomorrow's date** onto `exchange_rates`, `crypto_prices`, `market_prices` and investment snapshots — all `DATE NOT NULL`, with no timezone left in the value to recover the truth from. All 8 call sites now use `getDateOnlyInTZ(date, timezone)` with a new `getHouseholdTimezone()`, which reads the *global* setting so two members in different timezones cannot stamp one price with two dates. The two `investment_valuation_snapshots` read windows were rebuilt in date-only space as well — they had computed their boundary with runtime-local `setDate()` before ever reaching the formatter, so fixing only the formatting would have been half a fix. Existing future-dated rows are left alone deliberately: migration 018 blind-deleted them once and destroyed real rate data.

### Removed
- `startOfTodayLocal()` from `lib/date-utils.ts`. It existed only to serve the old `daysUntilDateOnly` implementation and had no other caller.
- The "19 exported functions" count from `AGENTS.md`'s date-helper section. It was already stale by two before this work — the same failure mode the migrations section warns about — so it is replaced with the `grep` that answers it.
- `CLAUDE.md`. It was a byte-identical copy of `AGENTS.md` — 485 lines carried twice so that Claude would load one and every other agent the other. Claude Code 2.1.277 falls back to `AGENTS.md` when a folder has no `CLAUDE.md`, which removed the only reason the copy existed. `AGENTS.md` is now the single entry point; `git show <commit>^:CLAUDE.md` recovers the file, though it holds nothing `AGENTS.md` does not.
- `scripts/validate-agent-parity.mjs` and the `pnpm lint:agents` step. `pnpm lint` is `eslint . && pnpm lint:dates` again. The parity half died with `CLAUDE.md`; the surviving map check was audited rather than kept on reputation, and it did not earn its place — it validated 13 filenames out of a 61-line map, eight of them framework names like `layout.tsx` and `page.tsx` that cannot disappear, while all 55 directory lines went unchecked. With no CI in this repository it ran only when someone typed `pnpm lint`, which made it a promise rather than the mechanism it was sold as. It never caught anything, and it printed "project map matches the tree" — a broader claim than it checked. `AGENTS.md` now says the map is orientation and to glob the tree when a specific path matters.
- `lib/12-auto-sync-fixes.md`, a 103-line implementation write-up from 0.15.4 sitting in `lib/` against the rule that all docs live in `docs/`. Nothing referenced it and nothing imports `.md`. Recoverable with `git show <commit>^:lib/12-auto-sync-fixes.md`.

## [0.33.0] - 2026-09-21

The application presents one mark everywhere. Minor rather than patch: the favicon
changes for every user — browser tab, bookmark, phone home screen — and `pnpm icons`
is a new command, even though the commit that carried it is typed `fix:`.

### Fixed
- The application shipped **two different logos**. The sidebar and login showed the `HI` ledger monogram; the favicon — browser tab, bookmark, phone home screen — showed an unrelated house-with-bars pictogram in `#8b2e2e`, a red found nowhere in the palette. They diverged because nothing generated one from the other. `scripts/generate-icons.mjs` (`pnpm icons`) is now that link: one block of geometry produces `icon.svg` and all three rasters.

### Added
- `pnpm icons`, which regenerates the favicon set from a single source. The favicon uses a deliberately **reduced** form of the mark — the frame, crosshair and register tick collapse into noise at 16px, which is the size a favicon is seen at. `apple-icon.png` is now a full-bleed square, since iOS applies its own corner mask and the previous file was being rounded twice.

### Removed
- `docs/superpowers/` and `docs/reviews/` — 31 files, 16,052 lines of implementation plans and design specs for features that all shipped between March and August 2026. The 0.32.0 prune missed them because its sweep ran over `docs/*.md` without recursing. `docs/README.md` records them with the command to restore any from git history.

## [0.32.0] - 2026-09-21

A cleanup release. 10,648 lines left the repository and 540 arrived. Minor rather
than patch: an admin route and a feature were removed, and 22 dependencies left the
install surface — more than a patch implies, even though none of it changes what a
household does with the app.

### Removed
- 39 unreachable modules found by walking the import graph from Next.js's entry points — 33 under `components/ui/` including the unused Recharts wrapper, two byte-identical duplicates of the `hooks/` versions, `lib/supabase/proxy.ts` (no caller since the root proxy became a pass-through), two orphaned util modules with their tests, and `styles/globals.css`.
- 22 dependencies whose only consumers were those files, among them every Radix package behind a deleted component, `react-hook-form` (imported by nothing), and `tailwindcss-animate` (a v3-era leftover; the CSS imports `tw-animate-css`).
- 490 lines of documentation teaching patterns the project rejected: a React Hook Form tutorial using packages that no longer install, and a state-management example recommending Zustand, which the architecture doc separately explains the project does not use.
- 25 troubleshooting entries that were generic programming advice, and two that had stopped being true.
- `/admin/sistema/tri-swiss`, the live component sample. It served development only but shipped to every household instance and to the public demo. What it demonstrated moved to the design reference.
- Five documents from `docs/`, 2168 lines, all finished plans or duplicated guidance — including a 693-line third copy of the agent instructions that nothing loads. `docs/README.md` indexes what remains and names each removal with the commands to restore it from git history.
- The README footer version line. It was the fourth place the version lived and the one that went stale, sitting on 0.30.0 while the app reported 0.31.0. Three places beat four and a checklist.
- `NEXT_PUBLIC_SITE_URL`, documented in five places and read by none since `getRedirectUrl` went with email confirmation in 0.30.0.
- Four superseded components (`settings-general`, `settings-transactions`, `veraz-alert`, `creator-badge`) and five v0 placeholder assets, each confirmed to have a live replacement.
- The CSV **import** feature — `lib/actions/import.ts` and `lib/csv-parser.ts` — and its README bullet. The code was intact and had been maintained as recently as PR #96, but its UI entry point had gone missing and nothing could reach it. Lux confirmed there are no plans to bring it back, so it goes rather than lingering as working code nobody can run. CSV **export** is unaffected: `app/api/export/route.ts` builds its own output and never used the parser.

### Added
- `scripts/validate-agent-parity.mjs`, run by `pnpm lint`: `CLAUDE.md` and `AGENTS.md` can no longer diverge in a merge. It names the first differing line.
- `docs/README.md`, an index of the documentation.

### Fixed
- Both agent files claimed no `.env.example` exists. It does, and the README tells you to copy it.
- The release checklist named two of the version's locations.
- `docs/02-architecture.md` and `docs/03-database-schema.md` both linked an `05-api-reference.md` that was never written. Every relative markdown link in the repository now resolves.


## [0.31.1] - 2026-09-21

Label work in the sidebar. Nothing about what the app does changes; what changes is
how plainly it tells you which instance you are looking at.

### Changed
- Dropped "El hogar que vas a ver no existe" from the login page's demo block. The banner directly above it already reads "datos ficticios", so the same screen said it twice.
- Moved the sidebar's environment badge out of the masthead and down to the footer, and renamed it: **Producción → Live**, **Previa → Preview**, **Local** unchanged, **Demo** as it was. Beside the wordmark it had nowhere to go — the two-line wordmark leaves no width for a label of any length, and `Producción` sat 16px *inside* the wordmark's painted column on an `xl` sidebar. The footer now carries the household name on its own line and `vVERSION · ENVIRONMENT` below it, as two chips: which build, which instance, in one place. The wordmark gets the full width back.
- Recoloured the environment badge so fill is the warning rather than decoration. **Preview** is now solid brand red, because on the Supabase hobby plan a preview deployment points at the **production** project — a throwaway branch build reading and writing the household's real rows is the most dangerous of the four, and it used to be the quietest. **Local** stays dashed and muted as the only environment where nothing is at stake. **Live** is solid neutral-dark, **Demo** keeps the darker red of its banner.

## [0.31.0] - 2026-09-21

The release that makes the project public: a demo anyone can open, a seed that
fills it with a household that does not exist, screenshots generated by command
rather than by hand, and documentation that matches the code. Nothing in this
release changes what a household instance does.

### Security
- `pnpm seed:demo --demo` now gives the three household accounts a random, unprinted password. They kept `demo-1234` — the password the README publishes — while `ana` is an **admin** and `bruno` a **member**, so anyone reading the documentation could have signed into a public demo as an administrator. The hourly reset in `supabase/demo/02-reset-job.sql` deletes rows `WHERE created_by = demo_id` and nothing else, so damage done as `ana` would not have been undone by it; only a re-seed would. Being a viewer protected the published account and did nothing for the two privileged accounts beside it. A local seed is unchanged: `demo-1234` stays, because that data never leaves the machine and the convenience is the point.

### Fixed
- Removed the codebase's last `[v0]` debug log, in `lib/supabase/server.ts`. It was a `console.warn` immediately followed by a `throw` carrying the same information, so a misconfigured deployment logged it on every `createClient()` call — seven times per request in practice. Its diagnostic value moved into the thrown error, which now names both variables and points out that `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is not the `ANON_KEY` name Supabase's own documentation uses, since setting the documented names is the likeliest way to reach it.

### Added
- Added `pnpm seed:demo` (`scripts/seed-demo.mjs`), which fills a local stack with a fabricated household so the app can be demoed and screenshotted without touching real finances. Thirteen months of history: two salaries with the June and December aguinaldo, fixed monthly bills, groceries and outings, a monthly dollar purchase, an alternating contribution to the brokerage account, six subscriptions across both currencies and three statuses, a three-asset portfolio with its valuation curve, and the exchange-rate series. It creates one admin, one member and one viewer through the admin API, so `handle_new_user` fires and the profiles are real. Because it writes with the service-role key and bypasses RLS, it refuses to run unless `NEXT_PUBLIC_SUPABASE_URL` resolves to localhost — there is no override flag — and refuses a database that already holds profiles unless given `--reset`. Row generation is deterministic, so re-seeding reproduces the same household. The portfolio it writes is single-currency end to end, because the app's buckets are: `createAsset` fills `cost_basis_ars` **or** `cost_basis_usd` and never both, and `deriveInvestmentData` adds the two legs into one cost — so filling both counts a purchase twice and reports a loss that never happened. Buy movements are negative for the same reason: a purchase takes cash out of the cartera. The fabricated valuation series is anchored to cartera cash plus position value, which is what `snapshotInvestmentValuations` records, so the first live snapshot continues the curve instead of drawing a cliff at today's date. It also writes next month's fixed commitments as projected rows, so `/proyecciones` — which opens on next month — shows the feature rather than an empty state. `--reset` clears `accounts` before `transactions`, because an account's "Conciliación inicial" row is owned by the account: `protect_account_opening_balance_transaction()` refuses a direct delete and only allows the cascade from the accounts trigger.

- Added `pnpm screenshots` (`scripts/capture-screenshots.mjs`), which drives a real browser over a local instance and writes `docs/images/`. Eleven screens at two viewports (1440x960 and 390x844) and both themes, with locale `es-AR` and the Buenos Aires timezone pinned so runs are comparable. `--scale` sets the device pixel ratio and defaults to 1: 1440px wide is already generous for a README embed, and 2 quadruples the bytes a regeneration leaves in git history. `docs/images/` tracks the captures the README uses, not all 44. It forces privacy mode off before first paint, because the toggle blurs every figure on the page and the captures would otherwise be uniformly useless. `PLAYWRIGHT_CHROMIUM_EXECUTABLE` points it at a browser already on the machine. Added `playwright` as a devDependency.

- Added demo-mode scaffolding for a public demo deployment (`lib/demo.ts`, `components/demo/demo-banner.tsx`, `supabase/demo/`). The demo is this same app as its own Vercel project against its own Supabase project with `NEXT_PUBLIC_DEMO_MODE=true`; the flag is unset everywhere else, so no household instance changes. It publishes one **`viewer`** account, and that single choice is the design: `can_write()` is true only for admin and member, so a viewer is refused every insert and update by RLS and cannot upload to storage — which means **the demo deployment needs no service-role key at all**. A member demo could not avoid one, because `lib/actions/transactions.ts` routes member writes through the admin client by design. `pnpm seed:demo --demo` creates that account last, so it cannot become the first-user admin, and asserts it owns nothing. `supabase/demo/` holds an hourly `pg_cron` reset that runs inside Postgres, so no key or worker exists outside the database to run it, an optional storage lockdown needed only if the account is ever promoted, and `03-clear-seed.sql`, which empties a seeded demo so the seed can run again — it refuses outright if the database holds any profile the seed did not create, and runs as one transaction, so a refusal deletes nothing. That file exists because `--remote` and `--reset` are refused together on purpose: re-seeding a demo should be a deliberate act rather than a flag that could be aimed at a household. `--reset` also no longer deletes the "Usuario Eliminado" placeholder: `20230101000038_deleted_user_placeholder.sql` gives it an `auth.users` row as well as a profile, so deleting every listed user cascaded away the account that inherits records whose creator was removed, and nothing short of replaying the migrations put it back. Demo mode also hides the avatar control and disables auto-sync on load, which would otherwise spend an external price API's rate limit on every stranger's page view.
- `/api/cotizaciones/crypto` now reads with the cookie-aware client instead of the service-role one. It only reads the household-global `custom_cryptos` setting, which `settings_select_all` already grants to any authenticated caller, so the escalation bought nothing — and it was the one read route a read-only account reaches that forced a public deployment to carry a secret key.
- `pnpm seed:demo` gained `--remote`, a narrow hatch for seeding a hosted demo project. It is refused unless the target has no accounts yet, and `--reset` is refused alongside it, so seeding over a database that already holds a household stays impossible regardless of flags.

### Changed
- The demo now labels itself from the first screen. `DemoBanner` only rendered inside the dashboard layout, so the login page — the first thing a visitor to the public demo sees — carried no indication that it was a demo and no hint of what to type. A new `app/auth/layout.tsx` puts the banner on every auth page, the login page prints the demo account and password when the flag is on (and drops the "create an account" link, since nobody can register on a demo), and the sidebar's environment badge reads `DEMO` instead of `Producción` — the demo deploys as a Vercel production environment, so the old label was true of the deployment and misleading about the data. The banner itself dropped its "what you add gets deleted periodically" line, which promised something impossible: the published account is a `viewer` and RLS refuses it every write, so there is nothing to delete.
- Generalised the one real person named in `docs/superpowers/plans/2026-03-11-cross-user-permission-scopes.md`; its QA checklist referred to a household member by first name. The repository is being prepared to go public and a planning document is not the place for it.
- Brought the documentation up to date with invite-only registration, which had landed in 0.30.0 without any doc outside the agent files and the changelog knowing about it. `docs/02-architecture.md` claimed dashboard routes were "protegidas por middleware de autenticación" — there is no `middleware.ts`, the root `proxy.ts` is a deliberate pass-through, and auth is enforced in layouts; it now says so and documents the sign-up flow and the no-email decision. `docs/01-getting-started.md` still walked the reader to `/auth/sign-up` and told them subsequent users need email confirmation; it now covers the first-run wizard, invite-only registration and the demo seed. `docs/03-database-schema.md` gained the `invites` table, including why `admin` is not an invitable role and why redemption lives outside a `"use server"` module. `docs/10-troubleshooting.md` pointed at a password reset flow the app does not have.

## [0.30.0] - 2026-09-20

### Added
- Added a household-name field to `/admin/sistema`. The name could previously only be set during first-run setup, and nothing else wrote the key, so a household could never rename itself. Saving calls `router.refresh()` because the sidebar footer reads the value in the dashboard layout, which `upsertGlobalSetting`'s own `revalidatePath` calls do not cover.
- Added admin-initiated password reset. With no email there is no self-service reset link, so `resetUserPassword` sets a new password through the admin client and returns it once for the admin to hand over out of band. Admin-only, refuses your own account (use Perfil) and the system placeholder. The readable-secret generator moved to `lib/readable-secret.ts` and is now shared by invite codes (3x5, ~73 bits) and temporary passwords (4x4, ~78 bits); `components/admin/invite-code-panel.tsx` became `one-time-secret-panel.tsx`, taking whole labels rather than a noun because Spanish agreement differs between "código copiado" and "contraseña copiada".
- Added invite-only registration. A new `invites` table stores the SHA-256 of a single-use code — the plaintext exists once, in the response to the admin who created it — with an optional email binding, a chosen expiry, and `revoked_at` so invites are archived rather than deleted. RLS is admin-only on every command; redemption runs server-side through the service-role client, so anonymous applicants never need read access and cannot enumerate the table. The claim is the `UPDATE` itself (`WHERE redeemed_at IS NULL` and unrevoked and unexpired), so two people racing one code cannot both win, and a failed account creation releases the claim rather than spending it.
- Added a first-run setup flow at `/auth/setup`. While no profile exists the route is public and creates the household's admin; afterwards the same URL continues as an admin-only wizard covering household name, timezone and opening accounts, and stops being reachable once `setup_completed` is set. Because that key is what closes the flow, an interrupted setup resumes where it left off, and the dashboard layout sends an unfinished admin back to it.
- Added `lib/invites.test.ts` covering code shape, the exclusion of confusable characters, normalisation across pasted spellings, and hash stability.
- Added the invite list to `/admin/usuarios`, with status (pending / expired / redeemed / revoked), the email binding, creation and expiry, plus revoke and regenerate actions. `listInvites` and `revokeInvite` already existed but nothing consumed them, so a code was invisible the moment its dialog closed. `regenerateInvite` is new: only the hash is stored, so regenerating cannot re-show the old code — it issues a replacement carrying the same role, email binding and validity window, then revokes the original, in that order so a failure cannot leave the admin with neither. Timestamps render through `formatDateTimeInTZ` with the household timezone rather than the browser's.
- Extracted `components/admin/invite-code-panel.tsx`, shared by the create dialog and the regenerate flow, so the once-only code display and its warning exist in one place.
- Revoked invites can be deleted from the list. The archive-over-delete default still holds for a redeemed invite, which records which account came from whose invitation; a revoked one records nothing, and revoked rows accumulate every time an invite is regenerated. `deleteInvite` refuses anything not revoked, so the guard does not depend on the UI hiding the button.
- The sidebar footer shows the household name instead of repeating `Home Intelligence`, which the header lockup above it already says. `household_name` had been written by first-run setup and read nowhere — a write-only setting — so this gives it its only consumer; `APP_NAME` remains the fallback while it is unset.
- Added an MIT `LICENSE`. The README had claimed MIT and linked `./LICENSE` for some time, but no such file existed, so the repository was in fact unlicensed — default copyright, no right to fork or reuse.
- Added `.env.example`, which the README's install steps already told the reader to copy. It documents that the code reads `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` rather than the `ANON_KEY`/`SERVICE_ROLE_KEY` names Supabase's own docs use — the mismatch constructs the client with `undefined` and fails later in a way that does not name the cause. `.gitignore` carried a blanket `.env*`, so it also needed a `!.env.example` exception.

### Changed
- Split the invite list into `Pendientes` and `Historial` tabs. Only a pending invite still needs a decision; redeemed, revoked and expired ones are a record of what happened. This supersedes deleting revoked invites, added earlier in this same release and now removed along with `deleteInvite` — the clutter it was meant to solve is what the history tab solves, and a log you can delete from is not a log.
- Brought the auth surface onto the design system. `/auth/sign-up` and the first-run form are rebuilt on the two-panel split the login page already used — brand mark, `font-mono` uppercase eyebrows with `tracking-[0.2em]`, numbered meta strips — and the wizard and error page drop `Card` for plain bordered containers. Removed the `rounded-full` icon medallions holding `DollarSign`, `ShieldCheck` and `AlertCircle`: the redesign uses no rounded corners anywhere (`grep -c rounded-` is 0 across the sidebar and users-management) and has a brand mark for exactly this slot. Decorative `Home`/`Wallet` icons on wizard labels went too, standing in for hierarchy the type already carries.
- Removed email confirmation from sign-up. Confirmation was doing two jobs — blocking unsolicited sign-ups and showing the applicant controlled the address — and invite-only removes the first entirely while an admin-named binding covers the second. Accounts are now created with `email_confirm: true` through the admin client and signed straight in, matching what the first-run flow already did. The app now sends no email at all, so no SMTP and no Supabase URL configuration are required.
- Invites must now carry an email. With nothing verifying the address, the one the admin names is all that ties an account to a person they meant to invite; an unbound code would have let its holder register under anything they typed. `claimInvite` still tolerates a null binding so invites issued before this change stay redeemable.
- The role now travels on the invite instead of the sign-up form. `initial_role` was a form field, so an applicant chose their own role and an absent field defaulted to `member`; the invite schema permits `member` and `viewer` only, leaving first-run setup as the sole path to an admin account.
- Extracted `COMMON_TIMEZONES` into `lib/timezones.ts`, shared by setup and settings so the two lists cannot drift.
- Brought the README's setup section up to date: Node 20.9+ (Next 16.1.6 declares `engines.node >=20.9.0`) rather than 18+, the local Supabase stack as the source of the development credentials, the full command list with the note that `pnpm lint` does not type check, `supabase/migrations/` rather than `scripts/` as the schema's source of truth, the three roles rather than two, the first-run setup flow, and the version footer moved off 0.1.0.

### Fixed
- The household-name field said it could be left blank but refused to save an empty value. The copy was right and the guard was wrong: `getGlobalSetting` maps an empty value to null and the sidebar already falls back to `APP_NAME`, so clearing the field now works and reverts the footer to the application's name.
- Email confirmation links from a preview deployment pointed at production. `getRedirectUrl` tested `VERCEL_PROJECT_PRODUCTION_URL` first, but that variable holds the project's production domain and is set on *every* deployment, previews included — so it always won and the `VERCEL_URL` branch beneath it was unreachable on Vercel. It now branches on `getAppEnvironment()`: the production domain in production, the deployment's own URL in preview, `NEXT_PUBLIC_SITE_URL` or localhost otherwise.
- The previous invite link granted nothing. It was `/auth/sign-up?initial_role=<role>` and carried no secret: `/auth/sign-up` was reachable directly, ungated, and linked twice from the login page.
- Viewers could upload avatars. The storage policies from migration 028 gate on `auth.role()`, which is the JWT role (`authenticated`) rather than the profile role, so read-only accounts could write into a `public: true`, world-readable bucket. The three write policies now also require `can_write()`; `avatars_select_all` is deliberately unchanged, since the bucket is public so avatars render without signed URLs.

### Migrations
- `20260920162714_create_invites.sql` — the `invites` table, its partial index for pending invites, and four admin-only policies.
- `20260920162856_gate_avatar_uploads.sql` — recreates the three avatar write policies with `can_write()`.
- `20260920164123_mark_existing_households_setup.sql` — sets `setup_completed` for households that predate the wizard, guarded by `EXISTS (SELECT 1 FROM profiles WHERE NOT is_system)` so a fresh database is left alone and still runs setup.

## [0.29.0] - 2026-09-15

### Added
- Added an upcoming-milestones feed to the dashboard, replacing the lone Veraz reminder. Subscription renewals, programmed transactions, dual-investment settlements and the Veraz check are gathered into one date-ordered list, with dates from both storage shapes reduced to their day in the reader's timezone before sorting.
- Made the projection chips interactive and per-user. Toggling one writes to `user_settings` and the server recomputes; `getSetting` already resolved a personal override ahead of the household value, so the dashboard simply stopped calling `getGlobalSetting` for those keys. No migration was needed and administration keeps setting the household default.
- Grouped the transactions list by day, with each day heading carrying its end-of-day balance for the accounts in scope, per currency and without conversion. The figure is a real account balance accumulated from every transaction up to that date, so a category, type, or search filter narrows the visible rows without altering it.
- Added free-text search to the transactions route. The `q` URL parameter is resolved server-side and matches on description, notes, debt name, and — by resolving names to ids first — category, account, and person; multiple terms are ANDed together while each term may match any field.

### Changed
- Reworked the dashboard position cards. `Saldo actual` promotes the previous month's close and the USD balances and drops its month-net line, which recomputed the same expression `Balance del mes` already showed as a hero; `Balance del mes` is renamed `Neto del mes`, since "balance" read as a running total rather than the period result, and it now states the change against the previous month in words rather than printing three unlabelled figures.
- Replaced colour as the sole carrier of meaning. Account-type and asset-type badges lost their hues because their labels already name them; status families moved onto one severity scale where only the destructive is filled red and a warning is distinguished by a dashed outline; chart series moved to ink with the governed turquoise reserved for a genuine second series; and the sparkline is now hand-rolled accessible SVG carrying a text summary.
- Named Lucide as the icon library and retired the planned `geist-icons` migration, since the existing stroke treatment already produces the contract's geometry.
- Reworked the transaction filters into a tiered query: search and period lead, the detail filters moved into a labelled disclosure panel reporting how many are applied, and a summary line states the record count with one removable chip per active filter.
- Squared the remaining page-local surfaces in the settings, administration, and quotation components, and replaced the quotation rate-series identity hues, crypto brand medallions, and directional sparkline colours with ink so colour is left only to the semantic change badges.
- Began the integral Tri-Swiss redesign with the governed ink, cream, Swiss Red, and Pastel Turquoise palette; corrected Space Grotesk, Space Mono, Zilla Slab, and display typography roles; and documented the single-PR migration and preview checkpoints.
- Softened repeated dark-mode borders to reduce glare in dense tables while preserving full-cream structural rules, and migrated legacy UI headings and financial figures away from the editorial serif role.

### Fixed
- Gave every icon-only button an accessible name. The worst case was the member-delete action, which screen readers announced as an unlabelled button.
- Stopped `formatDateTimeInTZ` from shifting a date-only value to the previous day: it was parsed as UTC midnight, which rendered it a day early in Buenos Aires with a fabricated time.
- Resolved account type labels across the server boundary. The map was exported from a `"use client"` module, so a Server Component received a client reference and printed the raw database value.
- Stopped logging a missing auth session as a server error, which was burying real errors in the Vercel dashboard.

## [0.28.0] - 2026-09-15

### Changed
- Increased the site backdrop visibility in both themes by lifting image opacity and reducing the two semantic muting layers, without changing its crop or foreground surfaces.

### Added
- Added a responsive split login composition with a custom ledger-inspired `HI` mark, editorial brand panel, subtle current-version label, compact `L`/`D`/`S` theme selector, and preserved authentication form behavior.

## [0.27.0] - 2026-09-15

### Added
- Added a site-wide Lux Solari editorial backdrop with coordinated light and dark artwork, responsive right-biased cropping, and restrained overlays that preserve content contrast across authentication and application screens.
- Added compressed 4K WebP delivery assets while retaining the PNG masters for future derivative work.

### Fixed
- Restored `pnpm-workspace.yaml` with an `allowBuilds` entry for `esbuild`, `sharp` and `unrs-resolver`. Without it a clean `pnpm install` fails with `ERR_PNPM_IGNORED_BUILDS` and pnpm writes an unusable placeholder stub in its place, which then has to be deleted before committing. pnpm 11+ reads this setting only from this file or the global config — the `pnpm` field in `package.json` is ignored and `.npmrc` is no longer read for pnpm settings — so there is no alternative committed location. The file carries a comment recording why it exists, since `de1651d` removed it for a Railpack build failure and Railway has not deployed since 2026-08-30.
- `eslint.config.mjs` now ignores `.claude/**`. Agent worktrees there are independent checkouts carrying their own generated `.next/` output, which made `pnpm lint` fail repo-wide with hundreds of errors in build artifacts whenever a worktree existed. The directory is gitignored but ESLint still traversed it.

## [0.26.3] - 2026-09-07

### Fixed
- New migration `20260907000001_fix_auth_user_null_tokens.sql` coerces the token columns on `auth.users` to `''`. `20230101000038_deleted_user_placeholder.sql` inserts the system user without listing them, and four (`confirmation_token`, `recovery_token`, `email_change_token_new`, `email_change`) have no `DEFAULT`, so they landed as `NULL`. GoTrue scans them into non-nullable Go strings, returning HTTP 500 (`converting NULL to string is unsupported`) from admin endpoints such as `GET /auth/v1/admin/users`. Confirmed present in production, not just locally. `phone`/`email` are excluded deliberately — `users_phone_key` is a non-partial unique index, so coercing it would collide.
- `scripts/gen-local-jwt.mjs` printed `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` — names no code reads. It now prints `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY`, matching `lib/supabase/{client,server,admin,proxy}.ts`. Following the script's own instructions previously built the Supabase client with `undefined` keys and failed confusingly at runtime.

### Changed
- Corrected the ES256 JWT guidance in `CLAUDE.md` and `docs/10-troubleshooting.md`. As of Supabase CLI v2.116.0 the local stack sets `GOTRUE_JWT_VALIDMETHODS=HS256,RS256,ES256`, so `supabase status -o env` values work as-is; `gen-local-jwt.mjs` is now documented as a fallback rather than a required step. The hardcoded JWK also proved deterministic across `supabase db reset`, so the old "update d/x/y/kid after every reset" instruction was dropped.

### Added
- Linux / rootless-Podman setup path for the local Supabase stack in `docs/01-getting-started.md` and `CLAUDE.md`, including the `mkdir -p supabase/{snippets,functions,schemas}` step that Podman requires because it will not auto-create bind-mount source directories the way Docker does.
- Troubleshooting entry for the Podman `statfs ... no such file or directory` failure, which surfaces only *after* all migrations apply and then rolls the stack back.
- Troubleshooting entry for the GoTrue 500 on `/auth/v1/admin/users`, plus the SQL to repair a stack that predates the migration.
- Backfilled the migration table in `docs/05-database-migrations.md`, which had drifted 14 entries behind `supabase/migrations/`. Table and directory now match exactly, verified in both directions.

## [0.26.2] - 2026-09-07

### Fixed
- **`buy_low` valuaba el principal bloqueado al precio del strike** — `computeDualInvestmentLockedValue` clampeaba el spot del activo bloqueado contra `strike_price` en ambas direcciones. Eso solo es dimensionalmente válido en `sell_high`, donde el strike cotiza el mismo activo que se bloquea. En `buy_low` se bloquea la moneda cotizante (USDT, spot ≈ US$1) y el strike cotiza la **contraparte** (BTC): `max(1, 78500)` daba 78.500 por unidad de USDT, y 10.689 USDT bloqueados figuraban como US$839.086.500 con una P&L de +9.446.765,8% sobre un costo base real de ~US$8.882. Ahora `buy_low` vale `principal × source_spot × min(1, counter_spot / strike)`, que es el principal intacto mientras el contrato no se ejecute y el valor de la contraparte asignada cuando sí. Sin precio de contraparte (`counter_coin_id` es opcional en el formulario) se omite el ratio y queda el principal a su propio spot. `sell_high` no estaba afectado.
- **Un precio sincronizado en cero ya no valua un contrato dual en cero** — el guard pasa a ser "estrictamente positivo", alineándose con la política que `resolveAssetUnitPrice` adoptó en 0.25.0: un precio 0 cae al costo base en vez de borrar el contrato del total de la cartera. Un `strike_price` no positivo (dato inválido) ahora ignora el clamp en vez de valuar la posición en cero.

### Changed
- **`resolveDualInvestmentLockedValue` extraída a `lib/asset-valuation-utils.ts`** — la math vivía inline en `lib/actions/investments.ts`, que es `"use server"` y por lo tanto solo puede exportar funciones async, lo que la hacía imposible de testear directamente. Ahora es una función pura con cobertura en `lib/asset-valuation-utils.test.ts`, incluyendo el contrato real que disparó el bug como caso de regresión.

## [0.26.1] - 2026-09-07

### Fixed
- **`/admin/usuarios` tiraba un `TypeError` en cada request sin sesión** — `getCurrentProfile()` devuelve `Profile | null`, pero `app/(dashboard)/admin/usuarios/page.tsx` usaba una aserción no-nula (`currentProfile!.id`). En una request sin autenticar la página se renderiza en paralelo con el `redirect("/auth/login")` del layout, así que `currentProfile` era `null` y el render lanzaba un `TypeError` sin capturar. La respuesta visible seguía siendo el 307 correcto al login (gana el redirect), así que era ruido en los logs y no una falla para el usuario. Ahora la página replica el guard de `app/(dashboard)/layout.tsx` y `app/(dashboard)/admin/layout.tsx`: `redirect()` está tipado como `never`, con lo que TypeScript estrecha el tipo sin aserción, y `getCurrentProfile` está envuelto en `cache()` de React, así que la llamada del layout y la de la página se deduplican dentro de la misma request.

## [0.26.0] - 2026-08-15

### Changed
- Dashboard KPI row restructured into two tiers: Saldo Actual, Balance del mes and Proyección de cierre on top, with an Ingresos/Gastos strip below.
- Ahorro estimado and Gasto estimado merged into a single Proyección de cierre card with a split bar, removing the duplicated metadata stack.
- Projection config (model, transfers, scheduled expenses) collapsed from six badge rows to one chip line, with the full explanation moved into the tooltip.

### Fixed
- KPI cards no longer render a large empty gap caused by forcing equal height over unequal content.
- All KPI values now share one type scale and baseline, with tabular numerals.

## [0.25.0] "Cantidad Justa" - 2026-08-15

### New
- **Montos derivados en gastos/ingresos sobre activos** — `registerAssetExpense`/`registerAssetIncome` (`lib/actions/investments.ts`) pasan a tener `spendCurrency`/`spendAmount` y `valueCurrency`/`valueAmount` opcionales: cuando no vienen, el monto fiat se deriva de `cantidad × precio unitario vigente` vía `resolveMovementAmount()`. Cripto deriva en USD (`crypto_prices`); acciones/CEDEARs/FCI/bonos derivan en ARS (`market_prices`, con fallback al precio manual cargado por Revaluar). Sin precio disponible la acción rechaza y la UI pide el monto a mano.
- **`AssetView.live_unit_price`** — Nuevo campo (`LiveUnitPrice | null`) que expone el precio unitario resuelto. Cumple la invariante `price × quantity === current_value_*`, porque `computeAssetCurrentValue()` y el campo salen ahora del mismo resolutor.
- **`lib/asset-valuation-utils.ts`** — Módulo puro y testeado con `resolveAssetUnitPrice()` / `resolveMovementAmount()` y la definición canónica de `QUANTITY_ASSET_TYPES`, que estaba duplicada entre `lib/actions/investments.ts` y `components/activos/constants.ts`.

### Changed
- **Un precio sincronizado de 0 pasa a contar como "sin precio"** — Antes `computeAssetCurrentValue()` solo chequeaba `!= null`, así que una fila de `crypto_prices`/`market_prices` con precio 0 (sync fallido, dato corrupto) valuaba la posición en 0 y la borraba del total de la cartera. Ahora `resolveAssetUnitPrice()` exige un precio estrictamente positivo: 0 y negativos caen al mismo fallback que "no hay cotización" (precio manual → costo base), y las operaciones que derivan montos piden el valor a mano en vez de registrar un movimiento de valor cero.
- **Los movimientos derivados quedan en la moneda de cotización del activo** — Cripto deriva en USD y bursátiles en ARS, que puede no ser la moneda del costo base de la posición. En un gasto sobre un activo eso deja `realized_proceeds_*` y `realized_cost_*` en baldes distintos, resueltos al normalizar por FX en lectura (según el toggle de cotización de la cartera) en vez de congelar un tipo de cambio en la escritura. Para que los baldes coincidan se puede usar el override manual y elegir la moneda del costo.
- **`registerAssetExpense`/`registerAssetIncome` devuelven el monto registrado** — El diálogo muestra en el toast el valor que efectivamente se guardó, que puede diferir del estimado si hubo un sync de precios entre el render y el envío.
- **Consulta de precio puntual en el camino de escritura** — Ambas acciones resolvían el precio construyendo los mapas completos (`select("*")` sobre el historial entero de precios). Ahora usan `getAssetUnitPriceDirect()`, una consulta acotada al activo con `limit(1)` (cripto por `coin_id` y luego por ticker; bursátiles por `asset_class` + símbolo, con los comodines de LIKE escapados). Si esa consulta no devuelve un precio positivo, cae a los mapas completos: `marketPriceKey()` normaliza con `trim()` de ambos lados y por lo tanto matchea símbolos guardados con espacios, algo que un `ilike` no puede replicar porque solo puede recortar el término buscado. El fallback garantiza que la escritura nunca sea más estricta que el precio que la vista ya mostró.
- **`needsManualAmount` en el resultado de ambas acciones** — Cuando el servidor no puede derivar el monto, el diálogo revela los campos de monto automáticamente en vez de pedir un valor cuyo campo está oculto detrás del toggle de override.

### Fixed
- **Espacio y Enter se perdían dentro de los diálogos de una posición** — La fila de `components/activos/assets-list.tsx` es `role="button"` con un `onKeyDown` que intercepta `" "`/`"Enter"`, hace `preventDefault()` y abre el modal de detalle; `AssetActions` renderiza sus siete diálogos dentro del subárbol de esa fila. Radix los portalea al `<body>`, pero React propaga los eventos sintéticos por el **árbol de componentes**, no por el DOM, así que cada tecla tipeada en un diálogo llegaba al handler de la fila. El handler ahora solo actúa cuando `event.target === event.currentTarget`, y la celda de acciones corta también la propagación de `keydown` (antes solo la de `click`).

## [0.24.0] "Proyecciones Bajo Control" - 2026-08-07

### Fixed
- **Porcentajes de Ahorro/Gasto estimado fuera de rango** — `projectedIncome` (`app/(dashboard)/page.tsx`) se calculaba una sola vez usando el modelo de la tarjeta de ahorro y se reutilizaba, sin querer, como denominador de la tarjeta de gasto también; además ningún cálculo protegía contra un ingreso proyectado positivo pero ínfimo, lo que permitía porcentajes de miles de por ciento. Ambas tarjetas ahora comparten un único `projectedIncome`/`projectedExpenses`, y cuando el ingreso es insuficiente para que un porcentaje tenga sentido (`|tasa| > 300%` o ingreso ≤ 0) se muestra el monto en pesos en su lugar.
- **Configuración de Proyecciones no aplicaba a todo el hogar** — `settings-projections.tsx` escribía en la tabla per-user `user_settings` (`upsertMultipleSettings`) pese a vivir detrás de la ruta admin-only `/admin/sistema`, así que los cambios de un administrador solo se aplicaban a su propia sesión. Ahora usa `upsertGlobalSetting`/`getGlobalSetting` sobre la tabla global `settings`, siguiendo el mismo patrón que `large_amount_multiplier`.
- **Mes y días transcurridos de la proyección ignoraban la zona horaria** — `currentYear`/`currentMonth`/`elapsedDays` se derivaban del reloj del servidor antes incluso de resolver `user_timezone`, pudiendo consultar el mes incorrecto cerca de la medianoche en Buenos Aires. Ahora se resuelve la zona horaria primero y se deriva la fecha con `getDateOnlyInTZ`.

### Improved
- **Modelo de proyección unificado** — Ahorro estimado y Gasto estimado dejan de tener modelo, sensibilidad y toggle de transferencias independientes por tarjeta; ahora comparten una única configuración (`projection_model`, `projection_sensitivity`, `projection_include_transfers`), eliminando la clase de bug de la primera corrección de raíz.

### New
- **Gastos programados en la proyección** — Nuevo ajuste global `projection_include_scheduled_expenses`: cuando está activo, los movimientos programados (Bola de Cristal) del resto del mes actúan como piso del gasto proyectado (`Math.max` contra la estimación estadística, nunca se suman) para no contar un mismo gasto dos veces.

## [0.23.1] "El Doble Filo (parche)" - 2026-08-01

### Fixed
- **Límite de solicitudes de Supabase Auth en producción** — `getCurrentUser()`/`getCurrentProfile()` (`lib/actions/profiles.ts`) no memoizaban su resultado, así que cada carga de página disparaba una llamada de red independiente a `supabase.auth.getUser()` por cada server action que las invocaba (decenas, contando `investments.ts` sola). El volumen agotaba el límite de solicitudes de Supabase Auth (`over_request_rate_limit`, 429) y tiraba a los usuarios a `/auth/login` con la sesión activa. Se envolvieron ambas funciones con `cache()` de React para que se ejecuten una sola vez por request.
- **`RangeError: Invalid time zone specified` cuando faltaba la configuración de zona horaria** — `DEFAULT_TIMEZONE`/`DEFAULT_TIME_FORMAT` vivían en módulos `"use client"` (`components/providers/timezone-context.tsx`, `time-format-context.tsx`); Next.js reemplaza todo export de un módulo `"use client"` por un stub que lanza si se invoca desde el servidor. Cuando la configuración `user_timezone` no estaba disponible, el fallback del servidor a `DEFAULT_TIMEZONE` terminaba pasando ese stub a `Intl.DateTimeFormat`, rompiendo el render. Ambas constantes se movieron a `lib/date-utils.ts` (sin `"use client"`).

## [0.23.0] "El Doble Filo" - 2026-07-31

### New
- **Inversiones duales (Dual Investments)** — Nuevo producto estructurado estilo Binance en `/activos`: bloqueá una porción de una posición cripto en un contrato Sell High/Buy Low con precio strike, APY y fecha de liquidación (`dual_investments`, migraciones `20260731000001`/`20260731000002`). La liquidación es siempre una carga manual — no existe una fuente de precio de liquidación automática — e indica si el contrato se ejecutó (convirtió a la contraparte al precio strike) o no (se mantuvo en la moneda original), con la opción de auto-compound para reinvertir directamente en un nuevo ciclo del mismo par. Las tres RPCs nuevas (`apply_dual_investment_open/settle/cancel`) se apartan deliberadamente del patrón de "valor absoluto precomputado" que usa el resto del módulo: calculan el delta contra la fila recién bloqueada con `SELECT ... FOR UPDATE`, en vez de contra un valor leído antes de tomar el lock, eliminando la ventana de "lost update" que un diseño de comparar-y-canjear hubiera dejado abierta. El valor bloqueado se pliega simétricamente (costo y valor) en `deriveInvestmentData()`, por lo que el snapshot diario, el resumen de cartera y el detalle nunca pueden divergir entre sí, y se expone por separado como "Bloqueado en inversiones duales" sin duplicarse en el total general. Ver `docs/16-investments-module-design.md` §15 (retirado en 0.31.1; está en el historial de git).

## [0.22.0] "Cuentas Claras" - 2026-07-30

### Fixed
- **"Efectivo insuficiente" al comprar cripto con saldo real disponible** — `getAccountCash()` (`lib/actions/investments.ts`), usada para validar compras, retiros, transferencias entre carteras y conversiones de efectivo, sumaba **todos** los movimientos de `investment_movements` sin distinguir su tipo. Los movimientos de gasto/ingreso pagados directamente desde una posición (ej. consumos con la tarjeta virtual de Binance, vía `registerAssetExpense`/`registerAssetIncome`) siempre quedan con `asset_id` seteado (la RPC `apply_asset_change` lo estampa siempre), así que `deriveInvestmentData()` ya los excluía del "Efectivo ARS/USD" mostrado en pantalla — pero `getAccountCash()` no aplicaba la misma exclusión, restándolos igual del efectivo validado. Con cualquier historial de esos movimientos, el efectivo validado terminaba por debajo del mostrado, rechazando compras con fondos de sobra. Se extrajo el criterio de exclusión (`isAssetLinkedCardMovement`) y el cálculo de efectivo (`computeAccountCash`) a `lib/investment-transfer-utils.ts`, compartido ahora por ambas funciones para que no puedan volver a divergir.

### Improved
- **Diálogos de compra, venta, depósito, retiro, transferencia y conversión más informativos** — El diálogo de "Comprar más" (`components/activos/asset-actions.tsx`) muestra el efectivo disponible en la cartera para la moneda elegida y bloquea el envío si el monto lo supera. El de "Vender" suma un atajo "Vender todo". Depósito/retiro (`cash-flow-dialog.tsx`) y transferencia entre carteras (`transfer-between-dialog.tsx`) muestran el saldo actual de la cuenta de origen y de destino. El diálogo de conversión de efectivo (`conversion-dialog.tsx`) suma botones de cotización (oficial/cripto/MEP) que completan el monto convertido automáticamente, en vez de exigir el cálculo manual.

## [0.21.2] "El Peso Justo" - 2026-07-28

### Fixed
- **Suscripciones en pesos se contaban al doble de su costo real** — El costo en USD de las suscripciones facturadas en ARS (`lib/subscription-utils.ts`, `app/(dashboard)/suscripciones/page.tsx`) se calculaba dividiendo `cost_ars` por un tipo de cambio fijo de 1000 en vez de usar la cotización tarjeta vigente (`usd_tarjeta`, ~1976 al cierre del 27/07). Esto inflaba al doble el "Promedio mensual", el "Compromiso mensual" y la proyección de 12 meses en `/suscripciones`. Se agregó `arsToUsd()`, que convierte usando la cotización tarjeta real (`sell_rate`) y devuelve 0 en vez de un valor inventado cuando no hay cotización sincronizada.

## [0.21.1] "La Señal Renovada" - 2026-07-14

### Fixed
- **Actualización confiable del favicon** — Las URLs de los íconos ahora incluyen la versión de la app. Cada actualización publica recursos con una dirección nueva, evitando que el navegador mantenga un favicon anterior en caché.

## [0.21.0] "La Casa en Orden" - 2026-07-14

### Improved
- **Favicon de finanzas del hogar** — El monograma abstracto fue reemplazado por una casa de trazo limpio con tres barras ascendentes. El ícono adapta su base tinta/crema al tema del sistema y reserva el bordó para el indicador financiero, con variantes optimizadas para navegador e iOS.

## [0.20.1] "El Saldo Fantasma" - 2026-07-06

### Fixed
- **Saldo Actual no incluía transacciones de la cuenta legado** — La cuenta "Historial sin cuenta" (backfill de transacciones previas al sistema de cuentas) nunca tuvo su `impacts_balance` corregido a `false` en la base de datos. El cálculo de Saldo Actual del Dashboard (`getCumulativeBalance`) confiaba únicamente en esa columna, a diferencia de Total ARS en Cuentas y el resto de los totales globales, que ya excluían `type = 'legacy'` explícitamente. Se centralizó la exclusión en un helper compartido (`buildImpactsBalanceMap`) usado por todos los cálculos de saldo/reportes, para que no vuelva a desincronizarse.

## [0.20.0] "La Pseudotransferencia" - 2026-07-04

Las categorías de gasto ahora también pueden marcarse como "entre dos cuentas propias", para modelar gastos que en realidad mueven dinero (como pagar una tarjeta de crédito) sin dejar de contar como gasto en los reportes y presupuestos.

### New
- **Gastos "pseudotransferencia" (ej. pago de tarjeta de crédito)** — Una categoría de gasto con `is_internal_transfer = true` habilita el selector de cuenta destino en el formulario de transacciones (antes exclusivo de `type = 'transfer'`). `calculateAccountBalances` ahora también acredita la cuenta destino para gastos con `destination_account_id` (igual que una transferencia). `getGlobalBalanceFactor`/`aggregateGlobalTotals` distinguen el efecto en el saldo global (neutro si ambas cuentas integran el balance, igual que una transferencia) del efecto en los totales de reportes (`totals.expense` solo mira el origen, así que el gasto se sigue contabilizando completo). Se relajó el trigger `validate_transaction_account_semantics()` y se corrigió la validación duplicada en `lib/actions/import.ts` para permitir `destination_account_id` en gastos internos.

## [0.19.0] "La Vinculación" - 2026-07-04

Las categorías de gasto y transferencia ahora pueden restringirse a un tipo de cuenta específico desde Configuración, y las transferencias pueden marcarse como "entre dos cuentas propias" para habilitar el selector de cuenta destino.

### New
- **Restricción de tipo de cuenta por categoría** — `createCategory`/`updateCategory` aceptan un nuevo parámetro opcional `accountLinking` (`linksToAccountType`, `linksToDestinationAccountType`, `isInternalTransfer`) para escribir `categories.links_to_account_type`/`links_to_destination_account_type`/`is_internal_transfer` — columnas que ya existían pero solo se fijaban por migración (categorías del sistema) o por un heurístico de nombre (`inferLinkedAccountType`, ahora eliminado). Nueva UI en Configuración → Categorías → "Valores por defecto": un select de tipo de cuenta para gasto/transferencia, y un toggle "¿Es entre dos cuentas propias?" para transferencias que habilita el selector de cuenta destino en el formulario de transacciones (antes solo las categorías internas del sistema podían tenerlo).

## [0.18.0] "El Efectivo" - 2026-07-04

Gasto e Ingreso de tarjeta virtual ahora también cubren el efectivo sin desplegar de una cartera (ej. saldo ARS/USD de Binance que no está convertido a cripto), no solo posiciones puntuales.

### New
- **Gasto e Ingreso en efectivo de la cartera** — Nuevas acciones `registerCashExpense`/`registerCashIncome`, inserts directos en `investment_movements` con `asset_id = null` (sin RPC, no hay activo involucrado). `deriveInvestmentData` ahora distingue por `asset_id`: los movimientos `expense`/`income` ligados a una posición siguen sin afectar el efectivo derivado de la cartera, pero los que no tienen `asset_id` (en efectivo) sí lo hacen — igual que Depositar/Retirar, pero categorizados como gasto/ingreso de tarjeta en vez de transferencia. Disponible como botones "Gasto"/"Ingreso" junto a Depositar/Retirar/Convertir, tanto en `/activos` como en el detalle de cada cartera.

## [0.17.0] "La Tarjeta" - 2026-07-04

Los activos ahora admiten gastos e ingresos directos, para reflejar tarjetas virtuales de brokers cripto (Nexo, Binance) que gastan o acreditan saldo directamente en una posición. También se suma un atajo para comprar más de una posición ya existente, y las comisiones de red al mover cripto entre carteras.

### New
- **Gasto e Ingreso en posiciones (tarjetas virtuales)** — Nuevos tipos de movimiento `expense`/`income` en `investment_movements`, con `category_id` (reutiliza las categorías de gasto/ingreso existentes). Ambos reusan la RPC `apply_asset_change` para descontar/acreditar cantidad y costo base de forma atómica. No afectan el efectivo derivado de la cartera (`cash_ars`/`cash_usd`) ni la tabla `transactions` — el valor sale hacia o llega desde una red externa (tarjeta virtual), no desde la caja propia del hogar. Un gasto se trata como una disposición (realiza P&L, igual que una venta); un ingreso (cashback) puede acreditar cantidad a costo base $0.
- **Comprar más en una posición existente** — Acción "Comprar más" junto a "Vender" en el menú de cada posición; reutiliza `createAsset`, que ya fusionaba por promedio ponderado en una posición abierta del mismo tipo/ticker.
- **Comisión de red al mover activos entre carteras** — `moveAssetBetweenAccounts` y la RPC `apply_asset_move` ahora aceptan `quantity_from`/`quantity_to` por separado, así la cartera de destino recibe la cantidad neta (descontada la comisión) en vez de la cantidad retirada completa.

## [0.16.0] "El Pulso" - 2026-07-01

Los activos de Bolsa (acciones, CEDEARs, bonos y FCI) ahora se valorizan solos, con precios en vivo de BYMA y CAFCI. También se suma un gráfico de valuación en el tiempo por cartera y a nivel general de Activos.

### New
- **Sincronización de precios en vivo para acciones, CEDEARs, bonos y FCI** — Nueva tabla `market_prices` alimentada por data912.com (BYMA: acciones/CEDEARs/bonos) y argentinadatos.com (CAFCI: FCI), integrada en `/api/sync/all-prices` con el mismo cadenciamiento de 5 minutos que cripto y cotizaciones. Solo se sincronizan los tickers/fondos efectivamente en cartera (consulta dinámica contra `assets`, sin lista de seguimiento manual). Si un instrumento no tiene aún precio sincronizado, cae al precio manual cargado como respaldo.
- **Gráfico de valuación en el tiempo** — Nueva tabla `investment_valuation_snapshots`, un snapshot diario por cartera (upsert idempotente) generado en cada sync de precios. Cada cartera y la vista general de Activos muestran un gráfico con selector de rango (30D/90D/1A/Todo) y línea de referencia de costo desplegado. El historial es prospectivo: arranca en la fecha de esta versión, sin backfill retroactivo.

### Fixed
- **Bug de cost basis corregido (posición ETH en Binance)** — Un valor de costo mal cargado (~$839K USD para 5.96 ETH) inflaba el P&L no realizado del dashboard de Activos en ~-98.5%. Corregido en datos y se agregó una validación de plausibilidad en `createAsset` (costo por unidad no puede desviarse más de 20x del precio de mercado conocido).

## [0.15.4] "La Navaja" - 2026-06-29

Limpieza profunda de la interfaz: campos sin uso eliminados en transacciones y categorías, toggle de tema rediseñado, configuraciones reubicadas donde corresponden, y corrección de alertas que no se disparaban.

### New
- **Toggle de tema en el header** — Control de tres estados (Claro / Oscuro / Sistema) junto al toggle de privacidad. Se sincroniza con la preferencia del sistema operativo en modo automático.

### Improved
- **Umbral de "Monto Grande" calculado automáticamente** — El umbral ya no es un valor estático en ARS. Se calcula como promedio de gastos en una ventana histórica (3, 6 o 12 meses) multiplicado por un factor configurable. La configuración es global y se gestiona desde Admin > Sistema > Transacciones.
- **Seguimiento de Veraz ahora es por usuario** — El registro de último chequeo dejó de ser un ajuste global compartido. Cada usuario tiene su propio contador independiente.

### Removed
- `resendConfirmationEmail`, `getRedirectUrl` and `/auth/sign-up-success` — all reachable only from the confirmation-email flow. `/auth/callback` is deliberately kept: nothing reaches it now, but it is the landing route a federated `signInWithOAuth` flow needs unchanged.
- **Campos sin uso eliminados del formulario de transacciones** — Recurrente, Deducible de impuestos, Medio de Pago, Deuda/Préstamo y Monto bruto quitados del formulario de alta y edición.
- **Campos adicionales eliminados del formulario de categorías** — La sección de opciones adicionales (Recurrente, Medio de pago, Deducible, Presupuesto mensual) removida del alta y del diálogo de valores por defecto.
- **Pestaña "Tema" eliminada de Configuración** — El ajuste de tema se movió al header principal como toggle de tres estados visible en todas las pantallas.
- **Sistema de presupuesto mensual por categoría** — Badge "Supera presupuesto" y toda la lógica de seguimiento removidos por completo.

### Fixed
- **Alineación entre sidebar y header corregida** — El header usaba altura mínima con padding variable, produciendo un desajuste visual. Ahora ambos usan altura fija de 64 px.
- **Alerta de balance mensual negativo no se disparaba** — Guard `income > 0` impedía la alerta en meses sin ingresos y el umbral de Notificaciones era ignorado. Corregido: compara el déficit ARS directamente contra el umbral.

## [0.15.3] "Transferencias Restauradas" - 2026-06-28

### Fixed
- **Categorías manuales de transferencias restauradas** — El formulario de transacciones vuelve a mostrar las transferencias entre cuentas propias y las transferencias a/desde reservas. Solo las categorías internas de inversión quedan reservadas para los controles de Activos.

## [0.15.2] "Los Controles Correctos" - 2026-06-28

### Fixed
- **Depósitos y retiros de carteras con detalle** — Las transferencias creadas desde Activos ahora guardan descripción y notas con origen, destino, moneda y monto. Depósitos, retiros y transferencias entre carteras ya no aparecen como movimientos sin detalle en Transacciones.

### Improved
- **Categorías internas de inversión fuera del formulario manual** — Las categorías internas de inversión se ocultan del formulario normal de transacciones y las mutaciones manuales las rechazan. Los movimientos de efectivo de carteras deben hacerse desde los controles dedicados de Activos para preservar los saldos derivados.
- **Cerrar carteras sin borrar historial** — Las carteras de inversión ahora pueden cerrarse y reactivarse. Una cartera cerrada conserva saldos, posiciones e historial, pero queda fuera de los controles de depósitos, retiros, conversiones, compras y movimientos hasta reactivarse.

### Fixed
- **Eliminación de carteras sin activos huérfanos** — Eliminar una cartera ahora borra también sus posiciones, movimientos y depósitos/retiros asociados para no dejar activos o transferencias invisibles sin cuenta. El aviso de borrado refleja que es una acción destructiva.

## [0.15.1] "La Posición Completa" - 2026-06-28

### Fixed
- **Patrimonio neto sin doble conteo de dólares** — La tarjeta de Dashboard calcula el patrimonio neto desde saldos nativos: cuentas bancarias, billeteras, reservas, tarjetas de crédito como pasivos y carteras/activos desde el módulo Activos. Los equivalentes USD de transacciones ya no se agregan como si fueran dólares reales.

### Improved
- **Tooltip de composición del patrimonio** — La tarjeta de patrimonio se muestra en el Dashboard y explica sus componentes: cuentas ARS convertidas una vez, cuentas USD reales, carteras/activos ARS y carteras/activos USD.

## [0.15.0] "El Patrimonio" - 2026-06-28

Ground-up rebuild of the Activos (investments) module on a "derive, never store"
architecture — no state-maintaining triggers; all balances computed in server
actions. See `docs/16-investments-module-design.md` (removed in 0.31.1; it is in git history).

### Added
- **Carteras de inversión multi-moneda** — investment account type re-added; each cartera holds ARS and USD cash simultaneously (derived from transfers + movements). Create with opening cash, edit, delete (cascades positions/movements; deposit/withdraw transfers nulled via `ON DELETE SET NULL`). Excluded from the global balance and the `/cuentas` list.
- **`assets` table** — positions with weighted-average cost basis; types: crypto, stock, cedear, bond, fci, real_estate, hard_asset. Crypto auto-tracking via the Cotizaciones search. Illiquid/physical assets (real estate, gold, collectibles) attach to a lazily-provisioned "Patrimonio" holder cartera, addable without a platform.
- **`investment_movements` ledger** — `opening`/`buy`/`sell`/`conversion`/`swap`/`move`/`valuation`; cash reshuffles internal to a cartera. Atomic compound writes via `SECURITY DEFINER` RPCs (`apply_asset_change`, `apply_asset_swap`, `apply_asset_move`) — not triggers.
- **Cash & asset operations** — deposit/withdraw (single-currency, currency derived from the bank account), cartera↔cartera transfers, ARS↔USD conversion, buy/sell (realized-P&L data captured), crypto-to-crypto swaps, and cross-account asset moves.
- **P&L overlay & net worth** — unrealized (value vs cost, %) and realized (sells) P&L with configurable FX (crypto/oficial/MEP); "Patrimonio neto" card = liquid balance + investments value. Valuation history via `valuation` movements.
- **Module integration** — sidebar entry, owner badges on carteras/assets, member permissions (members operate only on their own assets; deletes route through the request/approve matrix so members can't touch admin records), `pending_deletions`/`pending_edits` + notifications + data-stats wiring.

### Changed
- `matchesTransferCounterparty` now gates investment carteras like savings reservas (cartera↔cartera must use the dedicated "entre carteras" category); investment accounts are only selectable in the main transactions form for transfers, never direct expense/income.
- The semantics trigger supports multi-currency investment accounts (single-currency transfer invariant) without affecting other account types.

## [0.14.0] "La Pizarra en Blanco" - 2026-06-28

### Removed
- **Módulo Activos eliminado para reconstrucción** — El módulo completo de gestión de inversiones fue removido: páginas `/activos`, componentes de cartera y activos, server actions `assets.ts`, utilidades `portfolio-utils.ts`, trigger de despliegue atómico, triggers y funciones de sincronización de pools de efectivo, tabla `assets`, tabla `investment_cash_pool_transaction_syncs`, columnas `is_asset_deployment`/`asset_id` en `transactions`, columna `cash_ars` en `accounts`, y el tipo de cuenta `investment`. Las cuentas de tipo inversión existentes fueron migradas automáticamente a tipo `savings`.

## [0.13.5] "La Reversa del Borrado" - 2026-06-27

### Fixed
- **Eliminar transferencias revierte efectivo de carteras** — La reversa del pool de efectivo ahora corre antes de borrar la transacción, cuando el registro de sincronización todavía existe. Al eliminar una transferencia hacia o desde una cartera de inversión, el saldo disponible vuelve a descontarse correctamente en `cash_ars` o `initial_balance`.

## [0.13.4] "El Dólar Duplicado" - 2026-06-27

### Fixed
- **Transferencias USD a cartera no duplican efectivo disponible** — Los saldos calculados para carteras de inversión ya no vuelven a sumar las transferencias internas USD que el trigger de Supabase ya aplicó a `initial_balance`. Esto evita que el formulario de activos y otras vistas basadas en `getAccountBalances` muestren el doble de efectivo disponible después de mover dólares a una cartera.
- **Tarjetas de cartera aclaran efectivo y valorización total** — Las tarjetas de Activos ahora etiquetan el número principal como Total valorizado y separan `Total efectivo`, `Efectivo USD` y `Efectivo ARS`. En carteras USD, el total de efectivo indica que incluye el pool ARS convertido a dólares.

## [0.13.3] "La Tarjeta Enterada" - 2026-06-27

### Fixed
- **Tarjetas de cartera incluyen Efectivo ARS** — La vista general de Activos ahora incorpora `cash_ars` al calcular el total, el efectivo disponible y el porcentaje no desplegado de una cartera USD. El detalle de cartera ya mostraba el saldo correcto; ahora la tarjeta resumen y las filas agrupadas quedan alineadas con ese valor.

## [0.13.2] "El Guardián del Saldo" - 2026-06-27

### Fixed
- **Pools de cartera sincronizados transaccionalmente** — Las transferencias hacia o desde carteras de inversión ahora actualizan `cash_ars` / `initial_balance` desde un trigger en Supabase. El saldo disponible queda atado a la inserción, edición o eliminación real de la transacción y deja de depender de un segundo UPDATE desde Server Actions que podía fallar o saltearse sin reflejarse en la UI.

## [0.13.1] "El Saldo Perdido" - 2026-06-27

### Fixed
- **Transferencia ARS→cartera USD acredita el pool de pesos** — Depositar pesos desde una cuenta bancaria en una cartera de inversión en USD (ej. Nexo) ahora incrementa el `Efectivo ARS` de la cartera. El sistema dejaba el pool ARS en $0 y sumaba erróneamente el equivalente en `USD Oficial` al `initial_balance`. El flujo correcto es: depositar pesos → `cash_ars` sube → el usuario convierte con "Convertir Efectivo" → `cash_ars` baja, `initial_balance` sube.
- **Panel "Convertir Efectivo" con relleno horizontal** — El panel lateral (Sheet) carecía de `padding-x` en su cuerpo, mostrando los campos pegados al borde izquierdo.
- **Revalidación del detalle de cartera tras depósito/retiro** — `revalidatePath` ahora también invalida la ruta dinámica `/activos/[id]` correspondiente, evitando que el usuario vea datos cacheados después de una transferencia.

## [0.13.0] "El Desdoblamiento" - 2026-06-27

### New
- **Dos cotizaciones simultáneas en transferencias ARS→USD** — El formulario ahora muestra dos filas de conversión independientes: una para USD Oficial y otra para USD Crypto. Ambos montos se calculan automáticamente a partir del monto en pesos y pueden sobreescribirse de forma individual. Al guardar, se persisten `amount_usd_oficial` y `amount_usd_crypto` en el mismo registro, eliminando el dash (—) que aparecía en la columna USD Cr. de la tabla de transacciones.

## [0.12.0] "La Firma del Dueño" - 2026-06-27

### New
- **Badge de propietario en tarjetas de cuenta y cartera** — En vista General, cada tarjeta de cuenta (bancaria, reserva, billetera, tarjeta de crédito) muestra el nombre del titular con un badge de color único por usuario. Las carteras de inversión muestran el mismo badge debajo del nombre de la cartera. Elimina la ambigüedad al ver cuentas del mismo banco/nombre pertenecientes a distintos miembros del hogar.

## [0.11.1] "La Memoria de las Tasas" - 2026-06-27

### Fixed
- **Monto destino en cero al editar transferencias cruzadas** — Si la transferencia original había almacenado el importe USD en `amount_usd_crypto` en lugar de `amount_usd_oficial`, el formulario de edición mostraba $0.00 en el campo destino y bloqueaba el auto-cálculo. Ahora el formulario lee ambos campos y usa el primero que sea distinto de cero.

### Improved
- **Persistencia de montos por cotización** — En el panel de transferencias cruzadas (ARS↔USD), cada tipo de tasa (Oficial, Crypto, MEP, Tarjeta) recuerda de forma independiente el monto que fue calculado o ingresado manualmente. Cambiar de tasa ya no descarta el valor anterior: volver a una tasa visitada restaura el importe correspondiente. Modificar el monto origen reinicia todos los valores para que se recalculen con el nuevo importe.

## [0.11.0] "La Doble Divisa" - 2026-06-28

### New
- **Doble pool de efectivo en carteras de inversión** — Las carteras de inversión rastrean efectivo en pesos y dólares por separado. Al registrar una transferencia hacia/desde la cartera, el pool correspondiente se actualiza automáticamente según la moneda de la cuenta origen/destino.
- **Panel de conversión de efectivo en cartera** — Nuevo panel "Convertir" en la cartera de inversión para mover fondos entre el pool ARS y el pool USD al tipo de cambio cripto del momento (editable). Soporta ARS → USD y USD → ARS con validación de saldo disponible.

### Improved
- **Tarjeta de salud del portafolio rediseñada** — Tres columnas: Efectivo USD, Efectivo ARS y Distribuido en activos. El total del portafolio combina ambas monedas usando el tipo de cambio cripto vigente.

## [0.10.5] "La Ronda de Precios" - 2026-06-27

### New
- **Agregar cripto desde el formulario de activos** — Al escribir un ticker desconocido, el formulario busca en CoinGecko y muestra un botón para agregarlo a Cotizaciones + disparar sync inmediato, sin salir del panel.

### Improved
- **Formulario de activos cripto rediseñado** — Dos campos editables: "Precio por unidad (USD)" (pre-llenado desde cotizaciones) y "Tasa USD/ARS" (pre-llenada desde la tasa cripto/blue). Los totales USD y ARS se computan en tiempo real al tipear cantidad, precio o tasa. Modo edición mantiene inputs directos de totales.

## [0.10.4] "El Margen Sin Datos" - 2026-06-27

### Fixed
- **Crash en pantalla Cotizaciones con criptos recién agregadas** — Criptomonedas con variación 24h o capitalización de mercado nulas en la base de datos provocaban un `TypeError: can't access property "toFixed"` que tumbaba la página entera. Ahora muestra `−` en lugar de intentar formatear un valor nulo.

## [0.10.3] "La Pizarra" - 2026-06-27

### Improved
- **Cotización por unidad en el formulario de activos cripto** — Al ingresar cantidad y ticker, aparece una tarjeta "Cotización de mercado" con el precio por unidad en USD y ARS, y los totales pre-calculados. Editar el total USD recalcula ARS automáticamente usando la tasa almacenada.

### Fixed
- **Tickers sin precio en DB ya no muestran cero** — Tickers registrados pero sin sincronizar (ej. USDT antes de una sincronización) ya no rellenan los campos con $0.00; el formulario cae al modo de entrada manual.

## [0.10.2] "Billetera Cuadrada" - 2026-06-27

### Fixed
- **Totales USD/ARS siempre en cero** — Los resúmenes "Total USD" y "Total ARS" de /activos filtraban los activos vinculados a carteras de inversión (`impacts_balance = false`), dejando los totales en $0. Ahora suman todos los activos del portafolio sin excepción.
- **Efectivo disponible incorrecto en carteras** — La tira de carteras y la lista de activos mostraban el balance contable de la cuenta como "efectivo disponible" en lugar del capital no desplegado (saldo inicial − activos). Ahora coincide con el detalle de cartera.
- **Slider de USD reemplazado por input** — El campo "Valor Total en USD" en el formulario de activos cripto era un slider difícil de usar. Ahora es un input de texto, igual que el campo ARS.

### Improved
- **Auto-llenado de precios en activos cripto** — Al tipear `cantidad ticker` (ej. `100 BTC`), el formulario busca el precio en la base de datos y pre-llena automáticamente los campos USD y ARS, expandiendo la sección de valores personalizados.

## [0.10.1] "El Rédito" - 2026-06-27

### Fixed
- **Ingresos y gastos directos en cuentas Reserva** — Las cuentas de tipo Reserva (Mercadopago, caja de ahorro, etc.) ahora permiten registrar Ingresos y Gastos directamente, sin necesidad de crear transferencias ficticias. Útil para intereses, rendimientos o cargos que se acreditan/debitan directamente en la reserva.

## [0.10.0] "La Cartera Perfecta" - 2026-06-27

### Added
- **Portfolio detail page** — Each portfolio now has its own `/activos/[id]` page displaying portfolio health (cash available vs. deployed), asset list with inline edit/delete, and portfolio controls (rebalance, close, delete).
- **Portfolio initial balance editor** — Set or adjust the portfolio's initial cash balance after creation. The health card shows how much cash is available to deploy vs. how much is already invested in assets.
- **Rebalance mode with sliders** — Adjust asset allocations as percentages using sliders. All asset amounts update atomically when saved, and total allocation is validated (≤100%).
- **Manual crypto value override** — For cryptos not in the price database or bought at a custom price, set a manual USD/ARS value in the asset form. Overrides auto-calculated pricing.
- **Simplified portfolio creation flow** — Two-step workflow: quick create dialog (name only) → detail page for distributing initial assets. Reduces friction and cognitive load.

### Improved
- **Consolidated crypto input** — Asset form now accepts a single "Quantity & Ticker" field for cryptos (e.g., "100 BTC" or "0.5 ETH") instead of separate quantity/ticker fields. Amounts auto-resolve from the crypto price database.
- **Portfolio UX navigation** — Clicking a portfolio card now navigates to its detail page rather than staying on the list view.

## [0.9.5] "El Colchón" - 2026-06-24

### Changed
- **Cuentas de Ahorro renombradas a Reservas** — El tipo de cuenta `savings` ahora se muestra como "Reserva" / "Reservas" en toda la interfaz. Las categorías de transferencia "Transf. a Ahorros" y "Transf. desde Ahorros" pasan a llamarse "Transf. a Reservas" y "Transf. desde Reservas". Incluye migración de base de datos que renombra las categorías built-in (UUIDs 000008 y 000009) y cualquier variante sembrada con el nombre anterior.

## [0.9.4] "Deuda Visible" - 2026-06-23

### Fixed
- **Credit card debt totals always zero** — The "Deuda tarjetas" and "Deuda tarjetas USD" summary cards on /cuentas were sourcing credit card accounts from `includedAccounts`, which already filtered out any account with `impacts_balance = false`. Since credit cards are intentionally excluded from the net balance perimeter, the filter returned an empty list and the totals showed $0. Fixed by deriving the credit card lists directly from `accounts` (all accounts), since the debt exists independently of whether the card impacts the balance.

## [0.9.3] "Decimales Fluidos" - 2026-06-19

### Fixed
- **Direct decimal amount entry** — Multi-currency inputs now preserve intermediate text such as `256.` instead of coercing it immediately to numeric `256`. Users can type `256.12` or `256,12` continuously in ARS, USD Oficial, and USD Crypto fields while exchange-rate calculations continue using the numeric value.

## [0.9.2] "Cursor Fijo" - 2026-06-19

### Fixed
- **Amount input cursor position** — Inserting a decimal point mid-number (e.g. placing cursor between digits and typing `.`) no longer jumps the cursor to end-of-string. Rewrote `AmountInput` to pre-emptively set the DOM value before calling `onChange`, so React's reconciliation sees `node.value === stateValue` and skips the DOM write that was resetting the cursor.

## [0.9.1] "Las Carteras" - 2026-06-19

### Added
- **Dedicated savings accounts** — New `savings` account type for liquid savings pots, separate from deployable investment portfolios.
- **Strict savings/investment transfer pairs** — Separate built-in transfer categories constrain both origin and destination account types.
- **Cash allocation slider** — Asset deployment now uses a native-currency slider plus manual input, with available and remaining cash shown live.
- **Bidirectional multi-currency entry** — ARS, USD Oficial, and USD Crypto recalculate in every direction, support pinned manual overrides, and display effective rates.
- **Portfolio strip in /activos** — Horizontal scrollable row of portfolio cards, each showing total value, cash vs. deployed breakdown, a proportional progress bar, and asset count. Cash balance is derived from the real account ledger balance.
- **Portfolio management actions** — Every portfolio now has a `...` dropdown (in both the strip card and the list section header) with four actions: Edit portfolio, View movements, Close portfolio (`is_active = false`), and Delete portfolio (with confirmation dialog). Members follow the same pending-deletion workflow as other resources.
- **Crypto auto-pricing** — Assets of type Crypto can be configured with a `ticker` (BTC, ETH, USDT, etc.) and `quantity`. USD and ARS values are calculated automatically from the latest `crypto_prices` rows at save time. The asset form shows a live preview of the computed value when a ticker+quantity are selected.
- **`ticker` + `quantity` columns on `assets`** — New nullable columns added via migration `20260619000002_assets_quantity_ticker.sql`. Used by `resolveAssetAmounts()` to determine computed vs. manual amounts.
- **`getTrackedCryptoOptions()` server action** — Replaces `getLatestCryptoPrices()`. Reads the user's `tracked_cryptos` and `custom_cryptos` settings directly instead of relying on sync history, so custom coins (e.g. USDT, DOGE added via /cotizaciones) appear in the asset form ticker dropdown immediately without requiring a sync run.
- **Native quantity display on asset cards** — Asset cards, compact table rows, and the detail modal now prominently show ticker + native quantity (e.g. "362.47 USDT") alongside USD/ARS values.
- **`COIN_META` expanded** — `lib/actions/crypto-prices.ts` now includes metadata for 16+ popular coins (USDT, USDC, BNB, DOGE, ADA, SOL, etc.) and accepts `coinMetaOverrides` so custom coins added via settings are correctly labeled during sync.

### Changed
- **Portfolio lifecycle is reversible** — Closed portfolios can be reopened through the same edit-approval workflow.
- **Safe account conversion** — Savings can become investment accounts; investment accounts can become savings only after all positions are removed.
- **Atomic deployment cap** — PostgreSQL locks the portfolio and rejects deployments above undeployed cash.
- **Investment accounts moved from /cuentas to /activos** — Investment-type accounts no longer appear in the accounts list or dashboard widget. `/cuentas` now shows only liquid balances (cash, bank, digital wallet, credit cards).
- **Deployment transactions are now expenses and immutable** — When an asset is linked to a portfolio, the system transaction is recorded as `expense` (was incorrectly `income`). The deployment cost is historical: it is only created/deleted when the linked account changes, never on value updates.
- **Asset grouping defaults to by-account** — `/activos` now defaults to grouping assets by portfolio. Each section header shows portfolio actions.

### Fixed
- **Deployment transaction trigger semantics** — `validate_transaction_account_semantics` trigger now bypasses validation for `is_asset_deployment = true` rows, preventing silent failures when creating deployment transactions. Existing deployment transactions backfilled from `income` to `expense` type.
- **PostgREST schema cache** — After applying Codex-session migrations, PostgREST schema cache was stale; required container restart to pick up new columns (`deployment_amount_native`, `links_to_destination_account_type`).

### Migrations
- `20260618000000` — Removes the `Activos Generales` seeded investment account from fresh installs.
- `20260618000001` — Converts legacy savings transfer categories to internal-transfer semantics.
- `20260619000000` — Seeds built-in savings and investment transfer categories with correct `links_to_account_type` and `links_to_destination_account_type` values.
- `20260619000001` — Removes stale seeded categories superseded by the new built-in ones.
- `20260619000002` — Adds `quantity NUMERIC` and `ticker TEXT` nullable columns to the `assets` table.
- `20260619000003` — Patches `validate_transaction_account_semantics` to bypass validation for `is_asset_deployment` rows; backfills existing deployment transactions to `expense` type.
- `20260619000004` — Adds `deployment_amount_native NUMERIC` to `assets`; adds atomic undeployed-cash enforcement trigger on the portfolio.
- `20260619000005` — Adds `links_to_destination_account_type` to `categories`; seeds dedicated savings and investment transfer categories with both origin and destination account type constraints.

## [0.9.0] "El Contable" - 2026-06-17

### Added
- **Multi-account system** — New `accounts` table with types: `cash`, `bank`, `digital_wallet`, `credit_card`, `investment`. Each account tracks name, currency (ARS/USD), initial balance, color, active status, and full creator/updater audit trail.
- **`/cuentas` page** — Account management UI with card view grouped by account type. Shows real-time calculated balance per account. Includes summary cards: Total ARS, Total USD, Tarjetas deuda.
- **`/cuentas/[id]` page** — Account detail page showing balance summary and full movement list. Credit card accounts show charges + incoming payments merged and sorted by date.
- **Account selector in transaction form** — Every transaction now records its `account_id`. The dedicated internal-transfer category shows origin + destination selectors and hides the legacy "Impacto en balance" section.
- **Dedicated internal-transfer category** — Adds “Transferencia entre cuentas propias”, independently from legacy savings categories, and requires different origin/destination accounts.
- **Opening-balance reconciliation** — Account opening balances create a synchronized transaction visible in transaction history and global balances without double-counting the account balance.
- **Credit card account flow** — AMEX, Visa, Master and other credit-card categories filter the account dropdown to `type = credit_card`.
- **Account selector in asset form** — Assets can be linked to an investment account. AssetsList gains a group-by-account toggle (Tags / Layers buttons).
- **Accounts summary widget on dashboard** — New widget showing up to 5 accounts inside the balance perimeter, including inactive historical accounts. Credit cards with negative balance (debt) are shown in destructive color.
- **Account filter in the transaction ledger** — Transactions can be filtered by either origin or destination account.
- **Balance perimeter toggle** — Every account can be included in or excluded from global balances while retaining its own signed balance, movements, projections, and history.
- **Projected transactions inherit `account_id`** — `createProjectedTransaction` now reads `account_id` and `destination_account_id` from FormData. The confirmation and edit flows (via `buildTransactionUpdateData`) already handled it.
- **`'account'` added to all permission surfaces** — `member_permissions.resource_type`, `pending_deletions.resource_type`, `resolveEditMode`, `settings-permissions.tsx`, `pending-requests.tsx`, `pending-edits-section.tsx`.

### Changed
- **Unified Balances page** — "Balance Mensual" and "Balance Anual" nav entries consolidated into a single "Balances" page (`/balances?tab=mensual` / `?tab=anual`). Old routes redirect automatically. `YearSelector` preserves the active tab when changing years.
- **Transactions table** — New "Cuenta" column (hidden on `< xl` screens) with colored type badge. Transaction details modal shows account and destination_account badges.
- **Activos sidebar icon** — Changed from Wallet to BarChart3; Wallet icon moved to new Cuentas nav entry.
- **Transfer form** — "Impacto en balance" section hidden when `is_savings_transfer` is true (account-to-account transfers now tracked via FK, not the boolean flag).
- **Signed credit-card balances** — Card expenses produce negative balances, payments move them toward zero, and positive balances represent credit in favor.
- **Batched account balances** — Dashboard and account summaries calculate all balances with grouped queries instead of querying each account separately.
- **Account workflow hardening** — Added server validation, account edit requests, permission enforcement, safe DateOnly ordering, and correct account deletion approval routing.
- **Unified perimeter accounting** — Dashboard, balances and projections now use the same account-aware aggregation. Inactive accounts remain included until explicitly excluded with `impacts_balance`.
- **Protected generated records** — Opening reconciliations and system categories are protected in the database and approval flows.
- **Portable CSV semantics** — Transaction exports preserve account and transfer metadata; imports recreate missing accounts and never recreate generated reconciliation rows.
- **Lifecycle consistency** — Global data clearing includes accounts, deleted users transfer account ownership, and asset mutations validate permissions and investment accounts.

### Fixed
- **UTF-8 encoding in trigger functions** — Migrations 000006–000008 were applied via Windows `psql` without setting `client_encoding`, causing multi-byte Spanish characters to be stored as garbled `??` sequences in trigger function bodies and category names. Migration 000009 re-creates all affected trigger functions and repairs the corrupted category name (“Conciliación de saldo inicial”). All future migrations now include `SET client_encoding = 'UTF8'` at the top.

### Migrations
- `20260617000000` — Creates `accounts` table with RLS, indexes, and two seed accounts with fixed UUIDs (MercadoPago digital_wallet, Activos Generales investment). Backfills `transactions.account_id` and `assets.account_id`.
- `20260617000001` — Adds `account_id` + `destination_account_id` to `transactions`; `account_id` to `assets`; `links_to_account_type` to `categories`; extends `pending_deletions` and `member_permissions` CHECK constraints to include `'account'`.
- `20260617000002` — Seeds `links_to_account_type = 'credit_card'` on the “Tarjeta de Crédito” expense category.
- `20260617000003` — Grants `SELECT/INSERT/UPDATE/DELETE` on `public.accounts` to `authenticated` and `service_role` (PostgREST permissions; `GRANT ON ALL TABLES` only applies to tables existing at migration time).
- `20260617000004` — Adds `accounts.impacts_balance`, enables account edit requests, protects account RLS by role, and preserves historical seed-account movements.
- `20260617000005` — Adds `categories.is_internal_transfer` and seeds the dedicated “Transferencia entre cuentas propias” category.
- `20260617000006` — Adds synchronized opening-balance reconciliation transactions and backfills existing accounts. Includes `SET client_encoding = 'UTF8'`.
- `20260617000007` — Protects generated records, adds transfer constraints, fixes card-category links, prevents permission bypasses and removes zero-value reconciliations. Includes `SET client_encoding = 'UTF8'`.
- `20260617000008` — Enforces account/category/transfer semantics in PostgreSQL and prevents forged ownership on direct inserts. Includes `SET client_encoding = 'UTF8'`.
- `20260617000009` — Encoding remediation: repairs garbled Spanish characters in the 4 trigger functions affected by the Windows psql encoding bug, and re-fires the opening-balance backfill to regenerate correct reconciliation descriptions.

## [0.8.8] "Con Todo Claro" - 2026-06-15

### Added
- **12-month cost projection chart in /suscripciones** — Full-width stacked bar chart showing projected monthly costs for the next 12 months. Flat base (indigo) represents monthly billing; spikes (amber) show non-monthly renewals hitting each month. Subscriptions without a renewal date are excluded with a count badge. Uses `advancePeriod()` so quarterly subs appear 4 times, biannual 2 times, etc.
- **Redesigned subscription summary cards** — Three focused cards: "Este mes" (real cash out this calendar month, including non-monthly renewals due now), "Promedio mensual" (prorated average across all active subs), "En Prueba" (trial service count).
- **Change password flow in /perfil** — New "Cambiar contraseña" card on the profile page. Requires the current password for identity verification before updating.

## [0.8.7] "Orden en la Casa" - 2026-06-14

### Changed
- **Proyecciones, Cotizaciones, Datos → /admin/sistema** — The three admin-only settings tabs were moved from the user-facing `/configuracion` page into `/admin/sistema` as sub-tabs (General, Proyecciones, Cotizaciones, Datos).

### Removed
- **Admin tabs from /configuracion** — Proyecciones, Cotizaciones, and Datos no longer appear in the user settings page. They were global system settings that had no business being exposed to members.
- **General tab from /configuracion** — Nothing in this tab was wired to anything (date format not honored anywhere, other controls were decorative). Removed entirely.

## [0.8.6] "Firma y Sello" - 2026-06-14

### Fixed
- **Eliminación de categorías propias** — Members can now delete categories they created (with 0 associated transactions). Previously the action hit an RLS block with no role check, and the error rendered outside the dialog, invisible to the user.
- **Error display in delete dialog** — Delete errors now appear inside the confirmation dialog instead of at the bottom of the settings page.

### Changed
- **Category permissions in /admin/permisos** — New "Categorías" row in the permissions grid (global and per-user). Admin can configure whether members can delete their own categories directly (`allow`), require admin approval (`request`), or block deletion entirely.
- **Category audit attribution** — Category list now shows creator and last editor per row. `created_by` and `updated_by` are populated on every create/update going forward.

### Migrations
- `20260614000000` — Extends `member_permissions` and `pending_deletions` `resource_type` CHECK constraints to include `'category'`.
- `20260614000001` — Backfills `created_by` on existing categories (assigns to earliest admin profile).

## [0.8.5] "Dashboard Compacto" - 2026-06-14

### Fixed
- **Dashboard card heights** — Removed `h-full` constraint from balance summary, assets summary, exchange rates panel, recent transactions, and Saldo Actual cards. Cards now size to their content instead of stretching to fill maximum container height, eliminating excessive empty space. KPI cards retain `h-full` for equal heights in their grid layout.
- **Category badges in Recent Transactions** — Increased max-width from 120px to 180px to display full category names without truncation.

## [0.8.4] "Tabla Legible" - 2026-06-14

### Fixed
- **Transaction table badges** — Category and type badges now display full text without truncation. Increased max-width constraints to accommodate longer category names like "Transferencias a Ahorros", "Gastos Personales", etc.

## [0.8.3] "Correcciones Rápidas" - 2026-06-14

### Fixed
- **Saldo Actual toggle and footer text** — Changed label from "Mes anterior" to "Mes Previo" and footer from "arrastrado desde..." to "desde cierre mes previo" for clearer language.
- **KPI projection model badges** — Fixed badge truncation in savings/expense KPI cards; projection model labels now display fully ("Extrapolación Mensual", etc.) instead of being cut off.

## [0.8.2] "Pulida e Responsiva" - 2026-06-14

### Fixed
- **Text wrapping and truncation** — Complete UI polish across 20+ components: badges, table cells, modal content, form fields. Implemented global pattern of `truncate max-w-[XXXpx]` and `break-words` for responsive text handling on small screens.
- **Equal-height card layouts** — Applied `h-full flex flex-col` + `flex flex-col flex-1` pattern to KPI cards, dashboard panels, balance summary, assets summary, and recent transactions for visual consistency.
- **Icon alignment in card headers** — Icons now use `shrink-0 h-10 w-10` to prevent compression when adjacent text is long or truncated.
- **Form and modal text wrapping** — Labels use `block mb-1`, inputs have `max-w-full`, and modal descriptions use `break-words`. Privacy-sensitive content blurs correctly in privacy mode.
- **Responsive alerts and banners** — Veraz alert and subscription renewal banner now wrap properly on mobile with layouts that adapt from `flex-col` (mobile) to `flex-row` (desktop).

## [0.8.1] "El Retrovisor" - 2026-06-14

### Changed
- "Saldo Actual" KPI card now has a two-button mode selector: "Desde inicio" (all-time cumulative balance) and the previous month name (balance as of the last day of the prior month). Fetches both values server-side on dashboard load; toggle is client-side with no page reload.

## [0.8.0] - 2026-06-13

### Added
- "Saldo Actual" KPI card on the dashboard: cumulative running balance from the first recorded transaction to today, shown as ARS + USD Oficial + USD Crypto stacked. Subtitle shows the date of the first recorded transaction for transparency.
- "Saldo arrastrado" row in the monthly balance table: prefix-sum of monthly balances starting from the carry-in value at the beginning of the selected year, showing the running position at the end of each month column.
- `getCumulativeBalance(params?)` server action in `lib/actions/transactions.ts`: queries all non-projected transactions up to an optional date ceiling, respects data-scope filter.
- `lib/cumulative-balance-utils.ts`: pure utility functions `computeNetBalance` and `computeRunningBalances` (6 unit tests).

## [0.7.1] - 2026-06-13

### Fixed
- Assets now record `created_by` on creation — they correctly appear in the "mine" data scope view
- Card-view delete dialog lifted out of `DropdownMenuContent` to fix Radix UI portal conflict

### Added
- `AssetDetailsModal` — click any row or card to see full asset details
- `AssetsCompactRow` — table row with DropdownMenu (Edit/Delete); creator badge below asset name
- `getAssetTypeBadgeStyle` utility with colored badges per asset type (Crypto, Acciones, Ahorros, Otro)

### Changed
- `AssetsList` full rewrite: compact table ↔ card grid view toggle (persisted in localStorage), stacked sections by asset type, creator/updater profile badges via FK join on `created_by`/`updated_by`
- `getAssets` now joins `creator` and `updater` profiles; `updateAsset` records `updated_by`

## [0.7.0-HOTFIX-1] - 2026-06-13

### Fixed
- Projected transactions no longer affect balance totals, dashboard KPIs, annual balance, or the negative-balance notification until confirmed. Added `is_projected = false` guard to `getMonthlyBalanceByYear`, `getAnnualBalanceComparison`, `getMonthlyTotals`, `getYearlyTotals`, `getTopTransactionsByAmount`, and the notifications balance check.

## [0.7.0] - 2026-06-13

### Added
- Projected Transactions module (`/proyecciones`): create and manage projected transactions for future months
- Month/year selector in Proyecciones for navigating across months
- KPI cards: Gastos proyectados, Ingresos proyectados, Balance proyectado, Sin confirmar
- Confirmation flow: pre-filled modal lets users adjust actual amounts before confirming a projection
- "Proyecciones" sidebar nav item (CalendarClock icon)
- "Mostrar proyecciones" toggle in Transacciones filter bar
- Ghost row treatment for projected transactions in /transacciones: reduced opacity, violet left border, "● Proyectado" pill badge

## [0.6.0] - 2026-04-25

### Changed

- **Paleta Duotone Swiss**: reemplaza la paleta gris neutral por crema cálida (`#f5efe0`) con bordes tinta plena (`#0a0a0a`) y acento rojo sangre (`#8b2e2e`). Modo oscuro: negro puro + crema + rojo elevado (`#c04545`). Eliminado el sistema de sombras; la profundidad se comunica por color de superficie y borde.
- **Botones y badges**: base `font-mono uppercase tracking-[0.2em]`. Variant `default` pasa a relleno tinta (`bg-foreground`); `outline` rellena al hover; `ghost` solo cambia color de texto. Badges adoptan el patrón "signal pill" (relleno tinta) u "outlined dashed pill" del sistema de diseño.
- **Tarjetas**: eliminado `shadow-sm` y reducido radio de `rounded-xl` a `rounded`. La profundidad la da el borde y la diferencia `--background` vs `--card`.
- **Sidebar**: estado activo de navegación pasa a `font-bold text-foreground` (sin relleno de color). Badge de entorno (Live/Preview/Dev) reemplazado por pill monoespacio dashed monochrome.
- **Alertas y warnings**: ámbar → acento primario rojo; azul info → muted neutral. Eliminados violet/blue en badges de metadata de suscripciones y transacciones.
- **Tabla de balance anual**: fondos de sección verde/azul/ámbar → tonos `muted`; valores positivos → `text-foreground`, negativos → `text-destructive`.
- **Changelog (`/about`)**: íconos y colores de tipo de cambio (new/improved/fixed/removed) alineados con paleta duotono: foreground bold, foreground, muted-foreground, primary.

## [0.5.14] - 2026-04-03

### Added
- Agregada fila de "Balance del Mes" en la tabla de balance mensual sobre la sección de Gastos para visualizar de manera rápida el saldo dinámico del mes (Ingresos - Gastos - Transferencias que impactan balance) y facilitar la conciliación de cuentas.

## [0.5.13] - 2026-03-26

### Added
- Added custom generic `<AmountInput>` handling `,` replacement aggressively.
- Created `user_settings` isolated configurations fallback architecture.
- Forced `formatDateTimeInTZ` strict sync around `time_format`.

## [0.5.12] - 2026-03-26

### Added
- Added multi-selection Checkboxes to `transactions-table.tsx` to process bulk deletions. Added floating action bar and reused existing permission-aware deletion server action inside `deleteMultipleTransactions`.

## [0.5.11] - 2026-03-26

### Added
- Real-time client-side version notifier. A global `<VersionChecker />` polls `getAppVersion()` server action every 5 minutes and displays a Sonner toast with a reload action if a new version is deployed. Added `<SonnerToaster />` to root layout as it was previously missing.

## [0.5.10] - 2026-03-26

### Fixed
- Sidebar navigation did not fit on smaller vertical screens (e.g. 1440x900) and lacked a scrollbar. Added `overflow-y-auto` to a new middle wrapper container and reduced vertical padding of inner sections (`py-4` -> `py-3`) to make the UI more compact.

## [0.5.8] - 2026-03-12

### Fixed
- `updateUserRole()` server action used `createClient()` (RLS-bound); updating another user's profile was silently blocked by the `profiles` RLS policy. Switched to `createAdminClient()` (same pattern as `deleteUser()`).
- `getTopTransactionsByAmount()` ignored the `data_scope = "mine"` filter when the admin had `show_orphaned_records = true`. Two top-level `.or()` calls on the same PostgREST query builder are combined with OR at the URL level, not AND, causing the type filter and the created_by filter to be OR'd — returning all non-transfer records from all users. Fixed by replacing the second `.or()` with `.in("created_by", [...])`.
- Local dev email confirmation flow broken: `enable_confirmations = false` in `config.toml` caused GoTrue to auto-confirm users without sending any email, making the confirmation page a dead end. Set to `true` so confirmation emails flow correctly to Mailpit.

### Added
- Mailpit notice on the sign-up confirmation page, visible only in `development` environment, with a direct link to `http://localhost:54324`.

## [0.5.7] - 2026-03-12

### Added
- Orphaned records toggle in sidebar for admins in "mine" scope (`show_orphaned_records` cookie, default: `false`). Controls whether records owned by `DELETED_USER_PLACEHOLDER_ID` are included in personal budget queries across transactions, subscriptions, and assets.
- `lib/actions/orphaned-scope.ts` — `getShowOrphanedRecords()` / `setShowOrphanedRecords()` cookie actions, mirroring the `data-scope` pattern.
- `components/layout/orphaned-scope-toggle.tsx` — sidebar toggle component, visible only to admins in "mine" scope.

### Changed
- Admins in "Mis datos" scope now see **only their own records by default**. Deleted users' records no longer inflate personal budget and balance numbers. The toggle must be explicitly enabled to include orphaned records.
- 6 query sites across `getTransactions()`, `getTopTransactionsByAmount()`, `getMonthlyTotals()`, `getYearlyTotals()`, `getSubscriptions()`, and `getAssets()` now gate the orphaned branch on `getShowOrphanedRecords()`.

---

## [0.5.6] - 2026-03-12

### Added
- System placeholder profile (`id = 00000000-0000-0000-0000-000000000001`, `is_system = true`, name "Usuario Eliminado") seeded via migration 038. Satisfies the `profiles.id → auth.users CASCADE` FK constraint while keeping the profile row permanently alive.
- `is_system` column on `profiles` table (default `false`). Used to exclude the placeholder from `getAllProfiles()` and all user-facing lists/pickers without any UUID hardcoding at the query layer.
- `DELETED_USER_PLACEHOLDER_ID` constant exported from `lib/actions/profiles.ts` — single source of truth for the placeholder UUID across action files.
- `docs/TECHNICAL_DEBT.md` — tracks the preferred long-term soft-delete approach (TD-001) and the conditions under which it should replace the current placeholder strategy.

### Changed
- `deleteUser()` server action now reassigns all `created_by` and `updated_by` fields on `transactions`, `subscriptions`, and `assets` to the placeholder before calling `auth.admin.deleteUser()`. This prevents the FK `ON DELETE SET NULL` cascade from nullifying those fields, keeping records attributed to "Usuario Eliminado" instead of anonymous.
- `getAllProfiles()` now filters `is_system = false` so the placeholder never appears in user management, invitations, permission selectors, or creator/editor filter dropdowns.
- `getTransactions()`, `getTopTransactionsByAmount()`, `getMonthlyTotals()`, `getYearlyTotals()`, `getSubscriptions()`, and `getAssets()` — when `data_scope = "mine"`, admin users now also receive records owned by the placeholder (`created_by = DELETED_USER_PLACEHOLDER_ID`). Non-admin "mine" scope is unchanged.
- `profiles_delete_admin` RLS policy updated to block deletion of rows where `is_system = true`, preventing accidental removal of the placeholder via the client.
- `handle_new_user` trigger updated to exclude `is_system = true` rows from the first-user admin-promotion check, ensuring the placeholder never steals admin status from the first real sign-up.

---

## [0.5.5] - 2026-03-12

### Fixed
- User deletion in Admin → Usuarios failed silently with no feedback. The server action lacked a `try-catch`, so exceptions (e.g. missing `SUPABASE_SERVICE_ROLE_KEY`) propagated to the client as unhandled promise rejections. In React 19, these are swallowed with no visible error. Fixed by wrapping the server action in `try-catch` with `logServerError` logging, and adding `try-catch/finally` to the client handler so the user always receives a toast (success or error).

---

## [0.5.1] - 2026-03-11

### Changed
- `LoadingOverlay` redesigned to cover the full viewport (`fixed inset-0 z-[9999]`) with a frosted-glass backdrop and a centered spinner pill. Accepts a contextual `label` prop ("Creando…" / "Guardando…").
- `getUserBadgeStyle` (`lib/utils.ts`) rewritten with HSL color manipulation. Avatar color is now used only as a hue signal; saturation is forced to 70 % (light) / 75 % (dark) so badges are always vivid regardless of how desaturated the source photo was.
- `extractDominantColor` (`components/perfil/profile-form.tsx`) replaced with a 36-bucket hue histogram that classifies skin-tone pixels (H 8–35°, S ≥ 12 %, L 20–85 %) and prefers the most dominant non-skin hue if it covers ≥ 8 % of pixels. Includes correct `hslToHex` conversion.

### Fixed
- `UserAvatarBadge` in `settings-usuarios.tsx` was missing the `avatarUrl` prop — profile photos were never rendered in Configuración → Usuarios.
- `darkenHexColor` helper (naive RGB darkening) removed; it caused all badges to render as near-identical dark browns.

### Removed
- "Editor" column removed from the transactions table (`transactions-table.tsx`) to reduce row width; the editor filter in the filter bar is unaffected.

### Added
- Search box and role dropdown filter added to **Configuración → Usuarios** panel.
- Search box and role dropdown filter added to **Admin → Usuarios** panel.

---

## [0.5.0] - 2026-03-11

### Added
- Cross-scope permission system: admins can configure what members can do with records belonging to other members and to admins, independently of their own records.

### Changed
- Member role can now be granted auditor-level edit access by setting cross-scope permissions to "Permitir".

---

## [0.4.3] - 2026-03-11

### Fixed
- Permission settings were ignored when members deleted transactions or subscriptions; the flow always sent an approval request regardless of the configured mode.

---

## [0.4.2] - 2026-03-11

### Added
- Transfer direction configurable per category (Entrada / Salida preset).

### Fixed
- Global permission rows were being inserted instead of updated, leaving the oldest value permanently active.
- Category default values (Recurrente, Medio de pago, Deducible) were not applied to the transaction form on category selection.

### Changed
- Default permission mode changed from "Permitir" to "Solicitar aprobación".
- Category form options now wrap into two rows (`flex-wrap`) to prevent overflow on small screens.

---

## [0.4.1] - 2026-03-10

### Fixed
- `tailwind-merge` was stripping the `fixed` class from modals because it was combined with `relative`. Removed unnecessary `relative` from transaction and subscription form wrappers.

### Changed
- `backdrop-blur-sm` added to all dialog overlays.

---

## [0.4.0] - 2026-03-10

### Added
- Member edit permission system (global + per-user exceptions): allow / request-approval / block modes.
- Pending edit requests queue in `/admin/solicitudes` alongside existing deletion requests.
- `/admin/permisos` panel for configuring global defaults and per-user exceptions.
- Loading overlay (spinner) on all forms and settings panels during save operations.

### Changed
- Configuración → Usuarios is now read-only (no editing). Export and danger zone are admin-only.
- Transaction table deletion now uses `AlertDialog` instead of `window.confirm()`.
- Members receive a toast notification when their edit/delete request is queued for approval.

---

## [0.3.0] - 2026-03-05

### Added
- Six subscription statuses: Activo, Cancelado, Inactivo, En prueba, Gratis, Exploración.
- Billing periods: Bimestral, Bi-Anual, Gratis.
- Compact table view for subscriptions with toggle (preference saved in localStorage).
- Normalized monthly cost (`~$/mo`) derived from billing period, shown in cards, table and detail modal.
- Renewal alert banner (amber = upcoming, red = overdue) with session-level dismiss.
- "Renovaciones pendientes" section with inline Renovar / Desactivar actions.

### Changed
- Subscription form uses a single status selector instead of two boolean toggles.
- "Fin de prueba" field is only shown when status is "En prueba".
- Monthly totals exclude Gratis, Exploración and Cancelado subscriptions.

---

## [0.2.0] - 2026-02-15

### Added
- Advanced transaction filters: date range, type, category, creator/editor, min/max amounts.
- Secondary sort by `transaction_occurred_at` timestamp for same-date transactions.

### Changed
- Improved timezone handling for date-only fields to prevent off-by-one errors.

### Fixed
- Double-submit bug in transaction form when clicking the save button quickly.

---

## [0.1.0] - 2025-10-15

### Added
- Initial release: transactions (expense / income / transfer) in ARS, USD Oficial, USD Crypto.
- Monthly and annual balance views with income vs. expense comparisons and category breakdowns.
- Real-time exchange rates (oficial, tarjeta, MEP, crypto) with sync and history.
- Subscription management with renewal tracking and alerts.
- Asset and investment tracking with multi-currency valuation.
- Multi-user roles (Admin, Miembro, Espectador) with family-sharing model.
- Privacy mode (CSS blur on sensitive values) and dark/light theme support.

[Unreleased]: https://github.com/luxsolari/home-intelligence/compare/v0.36.0...HEAD
[0.36.0]: https://github.com/luxsolari/home-intelligence/compare/v0.35.1...v0.36.0
[0.35.1]: https://github.com/luxsolari/home-intelligence/compare/v0.35.0...v0.35.1
[0.35.0]: https://github.com/luxsolari/home-intelligence/compare/v0.34.0...v0.35.0
[0.5.1]: https://github.com/luxsolari/home-intelligence/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/luxsolari/home-intelligence/compare/v0.4.3...v0.5.0
[0.4.3]: https://github.com/luxsolari/home-intelligence/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/luxsolari/home-intelligence/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/luxsolari/home-intelligence/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/luxsolari/home-intelligence/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/luxsolari/home-intelligence/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/luxsolari/home-intelligence/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/luxsolari/home-intelligence/releases/tag/v0.1.0

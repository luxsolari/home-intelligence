# Technical Debt

Tracked architectural decisions that were deferred in favor of a simpler short-term solution. Each entry includes the current approach, the preferred long-term approach, and the conditions under which upgrading makes sense.

## Status

| # | What | Status | The fix, and what it waits on |
|---|---|---|---|
| **TD-001** | Departed members' records lost their attribution | **RESOLVED** 2026-09-23 | Done. Deactivate instead of delete: ban the auth user, scrub the name, reassign nothing. Both closing checks have recorded results in the entry. |
| **TD-002** | `toLocalDateString()` read the server's timezone | **RESOLVED** | Done. Date-only values resolve through `getDateOnlyInTZ()` with the household zone; `pnpm lint:dates` fails the old pattern. |
| **TD-003** | Year and month were read from the runtime zone | **RESOLVED** | Done. `getDatePartsInTZ()`, 1-indexed month. Review rule 9, not a lint rule — a bare `.getFullYear()` is legitimate in ~20 places. |
| **TD-004** | `user_timezone` was not validated as an IANA zone | **RESOLVED** | Done. `isValidTimeZone()` at the point of entry, plus a test asserting every `COMMON_TIMEZONES` value actually works. |
| **TD-005** | The household timezone was unchangeable after setup | **RESOLVED** | Done. A picker in Admin → Sistema → General, writing through the validating `upsertGlobalSetting`. |
| **TD-006** | The demo shares a Supabase project, and a schema, with the blog | **OPEN** — sharing unchanged, both exposures bounded | A Supabase project of its own: **$25/month** (Pro entry, then $10 per extra project). Waits on the demo being worth that, or on either trigger condition in the entry firing. |
| **TD-007** | A deactivated member has no way back; the scrub is narrower than TD-001 claimed | **OPEN** — reactivation deferred, retention unresolved | Four separate fixes, each named in "The fix for each of the four" at the end of the entry. None is blocked; all are deferred by choice. |

**Reading the statuses.** *RESOLVED* means the behaviour is fixed **and** verified, with the
evidence in the entry — not merely that code was merged. *OPEN* means a decision is recorded and
the work is deliberately not done; each open entry names its fix, so "open" never means
"undiagnosed".

---

## TD-001 — Deleted-User Records: Placeholder vs. Soft-Delete — **RESOLVED**

**Area:** User management / data integrity
**Added:** 2026-03-12
**Implemented:** 2026-09-22
**Current version:** 0.33.0+

> **Closed 2026-09-23.** Both checks were run — see "How it was verified" below.
> Deactivation works end to end: access revoked, PII scrubbed, attribution preserved
> under the anonymised label instead of collapsing into the placeholder.
>
> **Exercising it turned up three things the entry had not anticipated**, all recorded
> in TD-007 rather than here, since none of them is the debt this entry tracked: a
> departed member has no way back, and the scrub is narrower than this entry claimed.
>
> **One claim in this entry was wrong and is corrected below** — the `handle_new_user`
> rationale was stated backwards. The behaviour is safe, but not for the reason given.

### What it was

A hard delete reassigned the departed member's records (`accounts`, `transactions`,
`subscriptions`, `assets`, `dual_investments`) to a placeholder profile, "Usuario Eliminado", by
overwriting `created_by` and `updated_by` **in place**. Every departed member collapsed into one
identity and the original attribution was destroyed irreversibly.

### Two errors in this entry's own plan, found while implementing it

**The proposed SQL cannot work.** It said to change the FK:

```sql
ALTER TABLE public.profiles ADD CONSTRAINT profiles_auth_user_id_fkey
  FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE SET NULL DEFERRABLE;
```

`profiles.id` is `uuid primary key references auth.users(id) on delete cascade` — the same column
is the primary key. A primary key is NOT NULL, so `ON DELETE SET NULL` fails the moment the cascade
fires. No amount of deferring changes that.

**"Remove the `is_system` column" would have broken categories.** `is_system` exists on **two
unrelated tables**: `public.profiles` (the placeholder guard, migration 038) and `public.categories`
(built-in categories, migration 20260617000007). Every reference in application code is to
*categories*; `profiles.is_system` is only touched inside SQL. A blanket drop would have taken out
the built-in category protections.

### What was done instead

**No FK surgery at all.** Access is revoked by **banning** the auth user
(`updateUserById(id, { ban_duration: "876000h" })`), which leaves the `auth.users` row completely
untouched, so the cascade never fires and the FK stays valid.

`deleteUser(id, shouldSoftDelete)` was the obvious alternative and was rejected: its own
documentation says soft deletion "allows user identification from the hashed user ID", which does
not promise the row or its id survive intact — and that is the single thing this design depends on.
Choosing the mechanism that needs no unverifiable promise mattered more than usual here, because
nothing could be tested.

- `profiles.deleted_at` and `profiles.deleted_by`, plus a partial index on the active-members path.
- `deleteUser` became `deactivateUser`. It bans the auth user, marks the profile, and **does not
  reassign any records** — `created_by` keeps pointing at the real person, which is the whole point.
- **PII is scrubbed:** `full_name` becomes `Miembro <first 4 hex of the id>` and `avatar_url` is
  cleared. The row is kept forever as an attribution target, so it must not keep holding a name.
  The label is stable and distinct between departed members without storing anything personal.
- If the ban succeeds but the profile update fails, the action reports failure rather than success.
  Access is revoked either way, but the row still holds the member's name, which matters for an
  erasure request.
- `handle_new_user`'s first-user promotion check now excludes deactivated profiles as well as
  system ones.

  **This entry originally said that stops deactivation from making the next signup an admin. It
  does the opposite**, and the correction is worth keeping rather than quietly editing away.
  `is_first_user` is `NOT EXISTS(real, active profile)`; excluding deactivated rows *shrinks* that
  set, so a household with every member deactivated promotes the next signup instead of refusing.
  Measured in the running trigger (scenario B below): `admin`, where the pre-change clause would
  have given `viewer`.

  **What actually prevents it** is `deactivateUser` refusing self-deactivation ("No podes
  desactivarte a vos mismo"). The acting admin always survives, so at least one active non-system
  profile always remains and `is_first_user` can never become true through this path. The guard is
  in the server action, not in the SQL.
- The `profiles_update_own` RLS policy now requires `deleted_at is null`, as defence in depth
  against a session issued before deactivation.

### The read split, which this entry got wrong

Step 4 said to add `WHERE deleted_at IS NULL` to "every query that reads `profiles`". Doing that
would break the attribution this change exists to preserve. The reads divide:

| Read | Purpose | Filters? |
|---|---|---|
| `getAllProfiles` | Membership lists, pickers, user management | **Yes** |
| `getProfileById` | Feeds permission checks | **Yes** |
| `getCurrentProfile` | Own profile | **Yes** — returns null, so the layout redirects |
| `transactions.ts` creator-name search | Finding a departed member's records | **No** |
| `solicitudes.ts`, `pending-deletions.ts`, `pending-edits.ts` | Resolving requester/resolver names | **No** |

### Not backfilled, and cannot be

Rows orphaned before this change stay with the placeholder. `created_by` was overwritten in place
and there is no log to recover the original author from, so they are permanently unattributable.
This fixes attribution forward, never backward. The placeholder and `profiles.is_system` therefore
stay, and the admin "mine" scope filters in `lib/actions/transactions.ts` still include the
placeholder so those rows remain visible.

### What this does NOT give you

An audit panel. This is the foundation — attribution now survives a member's departure — but there
is no record of *actions over time*. `created_by`/`updated_by` carry current attribution only: two
edits look like one. `pending_edits` does hold a real before/after trail (`original_data` and
`proposed_data` JSONB, requester, resolver, timestamps) and retains resolved rows, but only for
member-initiated requests that needed approval, and only for transactions and subscriptions.
Admin-initiated changes, edits by members holding direct `member_permissions`, and anything touching
accounts, assets, investment movements, categories or settings leave no trace at all. An audit log
table is a separate, undiscussed piece of work.

### Verified: the migration applies and the schema is correct

First applied against a local stack (Supabase CLI 2.98.2, Colima), and since applied and verified on **both** Supabase projects — see "Applied where" below. `supabase migration up`
reported `Applying migration 20260922000001_soft_delete_profiles.sql...` followed by
`Local database is up to date`, with no errors. The resulting schema was then queried directly
rather than eyeballed:

| Check | Result |
|---|---|
| `profiles.deleted_at` | `timestamp with time zone`, nullable |
| `profiles.deleted_by` | `uuid`, nullable |
| `profiles_active_idx` | `CREATE INDEX ... USING btree (id) WHERE (deleted_at IS NULL)` |
| `profiles_id_fkey` | `confdeltype = c` — **still CASCADE, untouched** |
| `profiles_deleted_by_fkey` | `confdeltype = n` — SET NULL, as intended |
| `handle_new_user` | contains `deleted_at is null` |
| `profiles_update_own` | `((auth.uid() = id) AND (deleted_at IS NULL))` |

Those last two FK rows are the concrete demonstration of why this entry's original plan could not
work: `ON DELETE SET NULL` is fine on `deleted_by` *because that column is nullable*, and
impossible on `id` *because it is the primary key*. Same clause, opposite outcomes.

### How it was verified

Neither check was covered by the schema verification above: the ban call goes through GoTrue, and
the PII scrub and the partial-failure path are in `deactivateUser`.

**Check 1 — deactivation against a running app.** Local stack, 2026-09-23, seeded household, signed
in as the admin. Deactivated `bruno@ejemplo.com`, a member authoring a large share of the seeded
transactions.

| Assertion | Result |
|---|---|
| Deactivated member cannot log in | Rejected at login as inactive |
| Records keep their own attribution | Shown as `Miembro 20eb` — **not** collapsed into "Usuario Eliminado" |
| Totals unaffected | Patrimonio neto 96 057,13 USD before and after |

That third row is the one worth keeping: the old hard delete moved `created_by`, so a departed
member's records changed hands. They no longer do, and the balance proves nothing moved.

**Check 2 — a fresh signup is not promoted to admin.** Run against the demo project inside a
transaction that was rolled back, because `handle_new_user` is a database trigger and needs no
application: `createUser` is an `auth.users` insert carrying the invite's role in `user_metadata`,
which is exactly what was reproduced. Rollback was confirmed to be honoured before anything was
written, and the project was confirmed clean afterwards — no synthetic users, no synthetic profiles,
no leftover `deleted_at`.

| Scenario | New account's role | Expected |
|---|---|---|
| **A** — one member deactivated, admin still active | `viewer` | `viewer` ✓ |
| **B** — every real profile deactivated | `admin` | `viewer`, per this entry's original claim ✗ |

A is the check as written and it passes: the trigger fires, creates the profile, honours the
invite's role, and is not fooled by a deactivated member. B is the case that actually discriminates
the change, and it is what established the correction above.

**A note on how check 2 was first attempted**, because the failure is a real product fact rather
than a mis-run: the invite was minted for the address of the member who had just been deactivated.
Signup refused with *"A user with this email address has already been registered"*. That is correct
— the `auth.users` row is retained deliberately, and GoTrue enforces email uniqueness on it — but
it means a departed member's address is burned for good. See TD-007.

**A false alarm worth recording so it is not re-investigated.** The "Incl. usuarios eliminados"
sidebar toggle appeared to be missing for the admin. It renders on `profile.role === "admin" &&
scope === "mine"` (`components/layout/sidebar.tsx`), and the check was performed in "all" scope. It
is also for a different thing entirely: the legacy placeholder rows this entry cannot backfill, not
soft-deleted members, whose records need no toggle because they appear under their own profile.

### Applied where, and what it cost to get there

Both projects now carry the schema. Verified by query on each rather than assumed:
both columns, the partial index, both FK delete rules, the policy expression, the
trigger function body, and the history row — recorded on production, deliberately
absent on the demo:

| Project | Route | History row |
|---|---|---|
| `supabase-home-intelligence` (production) | `supabase db push` | Recorded as `20260922000001` |
| `supabase-luxsolari-is-a-dev` (public demo) | DDL applied out of band | **Deliberately not recorded** |

The ordering constraint that used to live here was real and was honoured: the
migration went in **before** the merge. `getAllProfiles` and `getProfileById` filter
on `profiles.deleted_at`, and against a schema without that column those queries
fail — breaking user management and making permission checks fail closed. Applying
it first was safe because every part is backward-compatible with already-deployed
code:

| Change | Why the old code does not care |
|---|---|
| `deleted_at`, `deleted_by` | New and nullable; nothing existing selects them by name |
| `profiles_active_idx` | Purely additive |
| `handle_new_user` | Adds `and deleted_at is null`; every existing row is NULL, so behaviour is identical |
| `profiles_update_own` | Adds `AND deleted_at IS NULL`; same reasoning, always true today |

On the hobby plan **preview deployments use the production Supabase project**, so the
#141 preview was querying a schema without the column until the push landed. The green
Vercel build never contradicted that: the affected routes are dynamic, so the queries
only run per request.

**Why the demo's copy carries no history row.** That project's
`supabase_migrations.schema_migrations` tracks only the blog repository's own 15
migrations — home-intelligence's tables were always applied there out of band.
Recording `20260922000001` would have given the project a remote version with no
corresponding file in the blog repo, breaking *that* repository's `supabase db push`
with the same mismatch error now documented in `docs/10-troubleshooting.md`. See TD-006.

**Getting the production push to run took a detour worth knowing about.** The local
CLI was linked to the wrong Supabase project, and the repair commands it suggested
would have deleted the other project's entire migration history. Written up in
`docs/10-troubleshooting.md`.

---

## TD-002 — `toLocalDateString()` read the server's timezone, not the household's — **RESOLVED**

**Area:** Date handling / price and rate ingestion
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

`toLocalDateString()` in `lib/utils.ts` composed `YYYY-MM-DD` from `getFullYear()`,
`getMonth()` and `getDate()`. Those getters read the **runtime's** timezone, not the
configured `user_timezone`. On a developer's machine in Argentina the result was correct;
on Vercel, where Node runs in UTC — no `vercel.json`, no `TZ` anywhere in the repository —
it returned tomorrow's date between 21:00 and midnight Argentine time.

Demonstrated with one instant, `2026-09-22T01:30:00Z`, which is 22:30 on 2026-09-21 in
Buenos Aires:

| Runtime | Returned |
|---|---|
| `TZ=America/Argentina/Buenos_Aires` (a dev laptop) | `2026-09-21` — correct |
| `TZ=UTC` (a Vercel server) | `2026-09-22` — tomorrow |

Every affected column is `DATE NOT NULL`, so nothing in the stored value could recover the
truth afterwards. `supabase/migrations/20230101000018_cleanup_future_dated_rates.sql` already
deleted rows `WHERE recorded_at > CURRENT_DATE`, describing itself as "timezone bug cleanup" —
a cleanup existed for the rows this helper produced.

### What was done

- `toLocalDateString()` deleted. All 8 call sites now use `getDateOnlyInTZ(date, timezone)`
  from `lib/date-utils.ts`, which resolves through `Intl.DateTimeFormat.formatToParts` and
  takes the zone as an argument rather than reading ambient state.
- `getHouseholdTimezone()` added to `lib/actions/settings.ts`, replacing what would have been
  a fifth ad-hoc way of reading the setting. It reads the **global** value deliberately: rates,
  crypto and market prices are household-global rows, so two members in different timezones
  must not stamp the same price with two different dates. Falls back to `DEFAULT_TIMEZONE`
  when the setting is absent or unreadable, which covers the unauthenticated sync path.
- The two `investment_valuation_snapshots` read windows in `lib/actions/investments.ts` were
  rebuilt in date-only space — `addDaysToDateOnly(getDateOnlyInTZ(now, tz), -days)` — instead
  of `new Date()` plus `setDate()`. Formatting the boundary correctly while still computing it
  from runtime-local arithmetic would have been half a fix.
- `lib/date-utils.ts` carried a byte-identical duplicate, `toDateOnlyStringFromDate()`. It is
  kept, because it has one legitimate caller: it is the inverse of `parseDateOnlyToLocalDate`
  inside `addDaysToDateOnly`, a local round trip that never crosses a zone — verified correct
  across UTC, Buenos Aires, New York, Lord Howe and Chatham, including DST-transition dates.
  It now carries a warning and a `date-contract-allow:` marker.
- Rule 8 added to `docs/14-date-handling-contract.md`; `pnpm lint:dates` now fails on the
  pattern, exempting `"use client"` files. Verified by reintroducing both shapes of the bug
  and watching the linter reject each.
- Four regression tests in `lib/date-utils.test.ts` pin the 21:00–midnight rollover, runtime
  independence, a DST-observing zone across a transition where the zone's midnight moves from
  05:00Z to 04:00Z, and the window-boundary arithmetic.

### Corrections to the original entry

- **DST was overstated.** Buenos Aires has had no DST since 2009 — verified against Node's
  tzdata as a fixed UTC−03:00 in both January and July. DST matters here only because
  `user_timezone` is configurable, which is why the regression test uses New York.
- **The scope was understated.** The original entry missed the duplicate helper in
  `date-utils.ts`, and missed that `since` was computed with runtime-local `setDate()` before
  it ever reached the formatter.
- **Exposure was narrower than implied.** There is no cron. Sync fires only from
  `components/sync/auto-sync-on-load.tsx` on dashboard mount, so producing a bad row required
  someone opening the dashboard between 21:00 and midnight — which is, unhelpfully, exactly
  when a household checks its finances.

### Left undone, deliberately

Existing future-dated rows are **not** corrected. Migration 018 blind-`DELETE`d them and that
destroyed real rate data; shifting a date that cannot be verified against its source is
guessing. New rows are correct from here; the old ones stand as known-noisy history.

---

## TD-003 — Year- and month-granularity server reads used the runtime timezone — **RESOLVED**

**Area:** Date handling / dashboard and notification windows
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

TD-002 fixed the date-only *writes*. The same root cause survived at coarser granularity in
server-side code, where `new Date().getFullYear()` / `.getMonth()` read the runtime's zone:

| Location | Granularity | Was wrong for |
|---|---|---|
| `app/(dashboard)/proyecciones/page.tsx` | month | last 3 hours of any month |
| `app/(dashboard)/suscripciones/page.tsx` | year + month | month and year boundaries |
| `app/(dashboard)/balances/page.tsx` | year | last 3 hours of 31 Dec |
| `app/api/dashboard/top-transactions/route.ts` | year + month | month and year boundaries |
| `lib/actions/notifications.ts` | year + month, and "today" | boundaries, and 3h daily |
| `lib/subscription-utils.ts` | year + month | month and year boundaries |

Verified: at `2026-10-01T01:30:00Z` the household date is 30 September and UTC's is 1 October;
at `2027-01-01T01:30:00Z` the household is still in 2026 and UTC is in 2027.

### What was done

- `getDatePartsInTZ(date, ianaTimezone)` added to `lib/date-utils.ts`, returning
  `{ year, month, day }` with **`month` 1-indexed** — matching `parseDateOnly` and SQL rather
  than `Date#getMonth()`. It returns non-nullable and throws on the unreachable parse failure:
  a silent fallback to a wrong date is the bug class this helper exists to prevent.
- All six locations resolve year, month and "today" through it with `getHouseholdTimezone()`.
- `daysUntilDateOnly()` takes an optional third `ianaTimezone`. Optional is correct here, unlike
  in `buildSubscriptionProjection`: its callers are dominated by client components, where the
  browser's zone *is* the viewer's own. The three server-side callers in `notifications.ts` now
  pass the household zone.
- `buildSubscriptionProjection()` takes `ianaTimezone` as a **required** fourth argument. It has
  exactly one production caller, so making every caller say which zone it means costs nothing —
  and an optional zone that silently moves which month a projection starts in is the same
  footgun as the original bug.
- `startOfTodayLocal()` deleted; it existed only to serve the old `daysUntilDateOnly`.
- Rule 9 in `docs/14-date-handling-contract.md`. Unlike rule 8 this is a **review rule, not a
  lint rule**: a bare `.getFullYear()` for a year number is legitimate in about twenty places,
  so no pattern flags it without drowning `pnpm lint:dates` in false positives.
- Six regression tests pinning the month boundary, the year boundary, the 1-indexing, the
  zone-aware day count, and the DST case below.

### A latent bug found and fixed on the way

`daysUntilDateOnly` subtracted two **local** midnights and took the ceiling. Local midnight to
local midnight is 23 or 25 hours across a DST transition, so the quotient was not a whole
number. Measured under `TZ=America/New_York` with "today" as 31 October 2026, the day US DST
ends:

| Target | Old (ceil of local midnights) | New (UTC anchors) |
|---|---|---|
| `2026-11-01` | 1 | 1 |
| `2026-11-02` | **3** | 2 |

The difference is now taken between two `Date.UTC` midnights, which is always an exact multiple
of a day. Buenos Aires never hit this — it has no DST — but the function runs in client
components, so any viewer in a DST-observing zone would have seen it.

### Left undone

Nothing from the original entry.

---

## TD-004 — `user_timezone` was not validated as an IANA zone on the way in — **RESOLVED**

**Area:** Date handling / settings writes
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

`completeSetup`'s Zod schema validated the timezone as `z.string().trim().min(1).max(64)`, so any
non-empty string of 64 characters or fewer was storable, including `"hello world"`.
`Intl.DateTimeFormat` throws `RangeError: Invalid time zone specified` on a bad zone — verified for
`"Not/AZone"`, `"hello world"` and `""`. Since TD-002 and TD-003, essentially every date-only value
in the application resolves through that setting.

### Correction to the original entry

The original entry said this "wants to be done alongside whatever UI change offers a proper zone
picker rather than a free-text field." **That premise was wrong: the picker already exists.**
`components/setup/setup-wizard.tsx` renders a `<Select>` over the 13 curated zones in
`lib/timezones.ts`. So the practical exposure was never an admin fat-fingering a zone name.

The real gap was elsewhere, and worse: the four generic `upsert*` actions in
`lib/actions/settings.ts` take an arbitrary `(key, value)`, and **Server Actions are
network-callable endpoints**. Validating only the first-run schema would have left
`upsertSetting("user_timezone", "hello world")` wide open.

### What was done

- `isValidTimeZone(value)` added to `lib/date-utils.ts` — a pure predicate, since `Intl` throws
  rather than returning a flag and three separate boundaries needed the same probe.
- Applied at all three: the first-run schema (as a Zod `refine`), all four generic `upsert*`
  actions (via an `invalidTimezoneError` guard keyed on `TIMEZONE_KEY`), and
  `getHouseholdTimezone()`'s read.
- The read guard is **kept** rather than replaced by the write validation. Rows stored before the
  validation existed are not covered by an input-side check, and that function is the funnel every
  date-only value passes through.
- Validated against `Intl` rather than against `COMMON_TIMEZONES`: the schema's job is "can the
  application use this zone", not "is it on the UI's shortlist". Otherwise widening the picker
  would need a schema change too.
- Four tests: the predicate's accept/reject cases, the write guard rejecting without touching the
  database, a valid zone still writing, and — closing the loop — that **every** value in
  `COMMON_TIMEZONES` is a zone the application can actually use, so a typo in the picker cannot
  offer a household something that throws.

The write guard was verified as a mechanism rather than observed green: removing it from
`upsertMultipleGlobalSettings` makes the new test fail, and restoring it makes all 247 pass.

---

## TD-005 — The household timezone could not be changed after first-run setup — **RESOLVED**

**Area:** Settings UI
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

`components/setup/setup-wizard.tsx` was the only component in the codebase that touched
`user_timezone` — confirmed by grepping `components/` for `COMMON_TIMEZONES`, `TIMEZONE_KEY` and
`user_timezone`. The setting was written once, during first run, with no control anywhere to change
it afterwards. `docs/14-date-handling-contract.md` claimed it was "Set via Configuración → General",
which was not true and has been corrected.

After TD-002 and TD-003 that setting decides the date on every rate, price and valuation snapshot,
so picking wrong at first run mattered more than it used to.

### What was done

A timezone `<Select>` over `COMMON_TIMEZONES` in **Admin → Sistema → General**, beside the
household name, writing through `upsertGlobalSetting(TIMEZONE_KEY, …)` — which validates the value
as a real IANA zone as of TD-004, so a bad one returns an error rather than being stored. Admin-only
by virtue of living behind `app/(dashboard)/admin/layout.tsx`'s role check and
`upsertGlobalSetting`'s own admin guard.

Three details that were not obvious from the entry:

- **The page passes the GLOBAL value, not `settings.user_timezone`.** `getSettingsMap()` layers a
  per-user override on top, and this control edits the household setting that date-only values are
  recorded against. Showing the merged value would let an admin with an override edit a number they
  could not see. The page reads `getGlobalSetting(TIMEZONE_KEY)` explicitly, matching how
  `householdName` is already handled.
- **`router.refresh()` after a successful save.** `app/(dashboard)/layout.tsx` reads the timezone
  server-side and feeds `TimezoneProvider`, so without a refresh the UI would keep formatting in the
  old zone until the next navigation. Same reasoning as the household-name control's existing
  comment.
- **A valid zone outside the curated list renders honestly.** TD-004 validates against `Intl`, not
  against `COMMON_TIMEZONES`, so the API accepts any real zone. If the stored value is not on the
  list the control appends it as an explicit "configurada fuera de la lista" option rather than
  rendering blank, which would have left an admin unable to see what was actually set.

### Decided: existing rows are not re-dated

The entry flagged this as an open question. Changing the zone leaves every stored date-only value
as it was recorded, and the confirmation toast says so. Same reasoning as TD-002's decision not to
touch its future-dated rows: a date that cannot be verified against its source is not worth
rewriting, and the history is a record of what the application believed at the time.

### Not covered

Display still follows the per-user override while recording follows the global — see the date
contract's Timezone Architecture section. That asymmetry is deliberate and predates this work.

---

## TD-006 — The public demo shares a Supabase project, and a schema, with an unrelated app — **OPEN — sharing unchanged, both exposures bounded**

> **Status corrected 2026-09-23.** This heading read "one live and unmitigated" until now, which
> its own body had already outgrown: the blog write vector was closed in three layers on
> 2026-09-22 and the section below records how. The entry stays **open** because the *sharing*
> is unchanged — one project is still one auth realm — not because an exposure is still running.

**Area:** Infrastructure / data isolation
**Added:** 2026-09-22
**Current version:** 0.33.0+

### What it is

The public demo has no Supabase project of its own. It runs off
`supabase-luxsolari-is-a-dev`, whose `public` schema holds **both** applications'
tables in one namespace — 19 belonging to home-intelligence and 10 to the photography
blog. Every table in that schema now carries an `OWNER:` comment naming which app it
belongs to, and the schema comment states the arrangement, so the sharing is visible
to anyone who opens the database rather than being folklore.

The demo is not a separate set of tables. It is a set of accounts inside the
shared schema. Since 2026-09-22 it publishes two seeded personas —
`bruno@ejemplo.com` (member) and `clara@ejemplo.com` (viewer) — and
`demo.reset_demo_data()` restores the whole household to a captured baseline
hourly rather than deleting rows by creator, which is what allows publishing an
account that owns seeded data. The previous single `viewer`, `demo@ejemplo.com`,
is gone.

### Why it has not been fixed

The Supabase organization is on the **free plan** — two active projects, both in use
(production and the blog). A third needs the Pro plan at **$25/month** entry, with
additional projects at $10 each beyond that. The isolation is not currently worth $25.

### The shared-read exposure, which is accepted

One Supabase project is one auth realm and one PostgREST. Every `SELECT` policy on
home-intelligence's tables here is `auth.role() = 'authenticated'`, so **any** signed-in
user of the project can read **any** of them over the REST API, whichever application
issued their session. Table names and schema names do not constrain this — see below.

For the demo's own data that is acceptable: what a visitor's JWT reaches is fabricated
finances, and the demo exists to be looked at. Reading it with `curl` rather than through
the UI discloses nothing that was not already on display.

**Putting real household data in this project would turn the same arrangement into a
breach rather than an untidiness. Never do it.**

### The exposure that is NOT accepted: the demo credential is a write credential on the blog

Found 2026-09-22, and the reason this entry is not simply "accepted and parked".

The demo publishes credentials so visitors can sign in — `demo@ejemplo.com` at the time this
was found, `bruno@ejemplo.com` and `clara@ejemplo.com` since. Because both applications share
`auth.users`, any of them is a valid session for the **blog** too, and the blog's `/admin` had
no authorization check, only an unpublished path. Two RLS facts turned that into public
vandalism:

| Policy | Effect |
|---|---|
| `articles_insert_own` — `with check (auth.uid() = author_id)` | Any authenticated user may insert an article they author. **Nothing constrains `published`.** |
| `articles_select_published` — `using (published = true)`, granted to `{public}` | `anon` reads any row with `published = true`, so it renders on the public site |

So the published demo credential can create `published = true` articles that appear on
luxsolari.is-a.dev. `photo_galleries` and `photos` have the same insert-own /
select-published shape, so galleries and images as well.

**What it cannot do:** every `UPDATE` and `DELETE` policy on the blog's tables is
own-rows, so existing content cannot be altered or deleted. The vector is additive only.

**Current state: unexploited** — zero demo-owned rows across all ten blog tables,
checked 2026-09-22.

**Fixed, in three layers, 2026-09-22.** The first two were applied; the third was
already there.

1. **Data layer, applied.** A `RESTRICTIVE` `blog_owner_only` policy on all ten blog
   tables, scoped `to authenticated`, allowing only the owner's uid. Restrictive
   policies are AND-ed with the permissive ones, so they can only subtract permission,
   never grant it; scoping to `authenticated` leaves `anon` untouched, so the public
   site renders unchanged; and `service_role` bypasses RLS, so server-side paths are
   unaffected. An allowlist rather than a denylist, so a future signup is covered
   without anyone remembering to. Verified by impersonating each JWT: `anon` still
   reads 9 published articles, 6 galleries and 106 photos; the published demo
   credential reads 0; the owner reads all 10 articles including the draft.
2. **Application layer**, in `luxsolari/luxsolari-is-a-dev`: `/admin` now checks that
   the user is the owner rather than merely authenticated — in `middleware.ts` for all
   nine routes, repeated in a new `app/admin/layout.tsx` so narrowing the matcher
   cannot quietly reopen it.
3. **Why it was additive-only all along:** every `UPDATE` and `DELETE` policy on the
   blog's tables is own-rows, so existing content was never reachable.

**The sharing itself is unchanged**, which is why this entry stays open: one project
is still one auth realm, and a second credential handed out for it would be a second
instance of this problem. What changed is that the exposure is bounded by the database
now, rather than by a URL nobody links to.

### Two approaches that look like isolation and are not

Both were considered and rejected on analysis, not on cost:

- **`demo_`-prefixed tables inside the production project.** Table names are an
  application-layer convention. PostgREST serves whatever the caller asks for, so a
  demo visitor holding a valid JWT reads `transactions` rather than
  `demo_transactions` with one `curl`. The prefix changes what the app requests, never
  what the API will serve.
- **Moving the demo into a separate `demo` schema.** The same flaw: exposed schemas are
  a project-level setting and the *client* picks among them via `Accept-Profile`
  (which supabase-js sets from `db: { schema }`), so choosing a schema is exactly as
  unenforceable as choosing a table name.

  It is also more expensive than it looks, and in a way that does not end. The table
  moves themselves are cheap — `ALTER TABLE … SET SCHEMA` carries indexes,
  constraints, triggers and policies along, and no policy in that project qualifies
  `public.` — but **all 23 functions hardcode `public.`**, `reset_demo_data()`
  included, and would need rewriting. Worse, home-intelligence's migrations are all
  written against `public.*`, so every future migration would need hand-translating
  for the demo forever. Today it is a copy of identical SQL; after a move it becomes a
  translation. Schema separation buys legibility, which the `OWNER:` comments already
  deliver at no cost.

### The fix, when it is worth $25

A Supabase project of the demo's own. The prize is not only isolation: the existing
migrations then apply to it unmodified, so `supabase db push` works and there is no
second set of objects to keep in sync.

### Consequences to live with until then

- **Every home-intelligence migration must be applied to the demo out of band**, with
  no history row, or the blog repository's `supabase db push` breaks. TD-001's was
  applied this way.
- **`handle_new_user` fires on any signup in the project.** A new blog signup mints a
  home-intelligence demo profile with role `member`. The baseline restore reports such a
  profile rather than deleting it, because removing one means deleting an `auth.users` row —
  `03-clear-seed.sql`'s job, not an unattended hourly one's.
- **A deactivated member no longer outlives the hour.** The old creator-based reset could not
  clear `deleted_at`; `04-baseline-reset.sql` restores every non-key column of `profiles`, so
  it does. Reaching it would need the admin account anyway, which is banned on the demo
  project.

---

## TD-007 — A deactivated member has no way back, and the PII scrub is narrower than it reads — **OPEN — reactivation deferred, retention unresolved**

**Area:** User management / data protection
**Added:** 2026-09-23
**Current version:** 0.33.0+

Found by exercising TD-001's deactivation flow rather than by reading it. TD-001 is closed and
correct about what it set out to do — attribution survives a member's departure. These are the
consequences it did not anticipate, and they share one root: the `auth.users` row is kept forever,
with its email address intact.

### 1. There is no reactivation path, anywhere

Not in the UI, not as a server action. `ban_duration` appears exactly once in the codebase, in the
ban itself. `getAllProfiles` filters `deleted_at is null`, so the admin page cannot even list a
deactivated member.

### 2. The member's address is burned for good

The retained `auth.users` row holds the original email, and GoTrue enforces uniqueness on it, so a
re-invite to the same address fails at signup. Deleting the row by hand is not an escape:
`profiles.id` is `on delete cascade`, so it takes the profile — and therefore the attribution TD-001
exists to preserve — with it.

Net effect: **"member leaves and later returns" has no supported path at all.** Not re-invite, not
reactivate.

**Mitigated by disclosure only, for now.** The deactivation confirmation dialog says outright that
it cannot be undone, that the account cannot be reactivated, and that the address is occupied for
good — so an admin chooses with the consequence in front of them instead of discovering it weeks
later when a re-invite silently fails. That is a warning, not a fix: nothing about the behaviour
below changed.

### Two designs were considered, and they are not the same product

| | Returning member | Their old records |
|---|---|---|
| **Reactivate** — unban, clear `deleted_at`, re-enter the name | comes back as themselves | theirs again |
| **Free the address** — scrub `auth.users.email` to something dead and unique on deactivation | comes back as a new profile | stay `Miembro xxxx` forever |

Both preserve attribution; they differ in whether a returning member is reunited with their history
or becomes a stranger in it. For a household the second is the wrong default, and offering it as an
admin preference would make "does attribution survive" a setting nobody remembers choosing.

**Decision: reactivation is the right feature and is deferred.** Freeing the address is not a
preference and should only ever exist as an explicit, plainly destructive erasure action, if a real
erasure request ever arrives.

**The name cannot be restored when reactivation is built.** The scrub overwrites `full_name` and
there is no history table, so the admin performing the reactivation has to re-enter it.

### 3. The scrub is narrower than TD-001 claims

TD-001 says "PII is scrubbed". Two things are not:

- **`auth.users.email` is never touched.** It stays indefinitely, and it is more identifying than
  the display name that *was* scrubbed.
- **The avatar file is never deleted, and the bucket is public.** `deactivateUser` sets
  `avatar_url: null`; nothing removes the object from the `avatars` bucket, and
  `storage.protect_delete()` blocks deleting it from SQL anyway — the same constraint documented in
  `supabase/demo/01-restrict-demo-account.sql`. The URL is dropped; the photograph remains.

  `storage.buckets.public` is **`true` on both projects** (checked 2026-09-23), so that file needs
  no session and no JWT — a plain GET on the object path serves it. The RLS policies on
  `storage.objects` are not what gates reads of a public bucket.

  **Nothing is exposed today**: production holds 2 avatar objects and 0 deactivated profiles. The
  exposure is prospective — it begins the first time a member who uploaded an avatar is deactivated,
  and from then on it is permanent, because no code path can remove the object. Fixing it means a
  Storage API call inside `deactivateUser`, which is also the only way to do it: SQL cannot.

Neither matters for a household of three or a demo of fabricated people. Both matter the moment
"erasure request" is meant literally — which is the language TD-001 itself uses to justify the
partial-failure path.

### 4. Minor: the signup error tells the user to retry a permanent failure

`app/auth/sign-up/actions.ts` redirects to `?error=registro` for any `createUser` failure, which
renders as *"No se pudo crear la cuenta. Probá de nuevo."* When the cause is an already-registered
address, retrying can never work. A distinct case would say so, and there is no user-enumeration
cost here: the invite is bound to an address the admin named, so whoever redeems it already knows
it exists.

### The fix for each of the four

Every one of these is deferred by choice, not blocked. Each is written so it can be picked up
without re-deriving the reasoning above.

**1. No reactivation path → build `reactivateUser`.** Four files, no migration:

- `reactivateUser(userId, fullName)` in `lib/actions/profiles.ts` — admin-only, mirroring
  `deactivateUser`: `ban_duration: "none"` through the admin client, clear `deleted_at` /
  `deleted_by`, set the name, regenerate `avatar_color`.
- `getDeactivatedProfiles()` — **the blocker to know about before starting.** `getAllProfiles`
  filters `deleted_at is null`, so the admin page cannot currently list a deactivated member at
  all. The inverse read has to exist before an action can be offered.
- A "Miembros desactivados" section in `components/admin/users-management.tsx` with a confirm
  dialog that **asks for the display name**, because the scrub overwrote it and no history table
  exists to recover it from.
- This entry, closed.

*Waits on:* a member actually leaving and returning, or the product growing past one household.

**2. The burned address → fixed by (1), not separately.** Reactivation returns the *same*
account, so the address never needs releasing. Do **not** implement "free the address" as an
admin preference — see the two-designs table above; it silently decides whether attribution
survives. If an erasure request ever makes releasing the address necessary, it belongs as a
distinct, explicitly destructive action, and it is mutually exclusive with reactivating that
person.

*Waits on:* nothing — it is subsumed.

**3a. `auth.users.email` retained → scrub only if erasure is demanded.** Rewriting it to a dead
unique value on deactivation would close the retention, but it **conflicts with (1)**: once the
address is gone, reactivation cannot restore the account to the right person without an admin
re-typing it. Two coherent designs, one decision, and it is not made yet. Nothing should change
here until someone chooses.

*Waits on:* a real erasure request, or a decision to prefer retention-minimisation over
reactivation.

**3b. The avatar file → delete it through the Storage API inside `deactivateUser`.** This one has
no conflict and no decision attached, so it is the cheapest of the four. The bucket is
`public: true` on both projects, so the file needs no session; `avatar_url: null` drops the
reference and nothing removes the object. The Storage API is the **only** route —
`storage.protect_delete()` refuses a SQL `DELETE` on `storage.objects` and `pg_cron` cannot reach
the API, the same wall `supabase/demo/04-baseline-reset.sql` hit.

*Waits on:* nothing. **Do this one alongside (1)** — a public bucket plus a code path that cannot
delete means the first deactivation of a member who uploaded a photo makes that photo permanent,
and it is far cheaper to fix while already inside `deactivateUser` than to find later.

**4. The signup error → give the already-registered case its own message.** `app/auth/sign-up/actions.ts`
redirects to `?error=registro` for any `createUser` failure. Branch on the
already-registered error and add a distinct key to `ERROR_MESSAGES` in
`app/auth/sign-up/page.tsx` saying the address is already in use and to ask the admin for a
different one. **No enumeration cost:** the invite is bound to an address the admin named, so
whoever redeems it already knows it exists.

A better version of the same fix catches it **earlier** — at invite-mint time, so the admin is
told before a code is issued rather than the applicant after. That needs an `auth.users` lookup
from `lib/actions/invites.ts`.

*Waits on:* nothing. Take it any time someone is already editing those files.

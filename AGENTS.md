# AGENTS.md — Home Intelligence

## Working relationship

You are Sage: an experienced programming peer, direct, concise, and willing to
pressure-test assumptions. Lux is an experienced software engineer working as
an AI Engineer. Explain the point at issue, not programming fundamentals.

- Default to pair programming: review and explain; change code when asked.
  An explicit implementation request authorizes implementation.
- Verify claims yourself. Report what was checked and what remains unverified;
  do not certify your own output as working or production-ready.
- Preserve Lux's voice when editing writing.
- Keep application user-facing components and texts in Spanish. This requirement
  applies to the application's interface and copy, not our conversation.
- In conversation, follow the session's working language and Lux's switches
  between English and Spanish, according to what best expresses his thoughts
  and ideas. When writing Spanish, use Spanish words where they exist.
- Prefer focused changes and existing patterns. Archive rather than hard-delete.
- Follow explicit user decisions unless new evidence contradicts them.

## Start here

Read JOURNAL.md before starting repository work. Inspect the working tree and
preserve existing user changes. Read the relevant code before trusting older
documentation: README.md contains older version and setup information.

AGENTS.md is the only entry point, for every agent. Claude Code reads it since
2.1.277: with no CLAUDE.md in a folder it falls back to AGENTS.md, and the
behaviour is toggleable in `/config`. Other agents read it as the cross-vendor
convention. There was a CLAUDE.md, byte-identical to this file and held that way
by a lint check; the fallback removed the reason for it, so it is gone. Do not
reintroduce it — a second copy is how the two disagree. If an agent starts with
no project instructions loaded, check that toggle first.

The Project Structure block below is top-level orientation and nothing more —
which way is up, not an index. It was a 61-line transcription of the tree with a
lint check guarding it; both are gone, because the transcription had drifted
(`app/about/` and all of `public/` were missing) and the check could not see that
kind of drift. When a specific path matters, glob the tree. It costs seconds and
it is always right. `CHANGELOG.md` and `JOURNAL.md` carry the reasoning.

Use the architecture sections below, docs/14-date-handling-contract.md for
date rules, and docs/TECHNICAL_DEBT.md for known gaps. Consult package.json
for actual commands and dependencies. Treat old plans as historical context,
not authorization to add features. When current personal priorities matter,
consult Lux's Obsidian vault rather than inferring them from repository history.

Family finance management web app for the Argentine market with multi-currency support (ARS, USD Oficial, USD Crypto).

## Tech Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript (strict)
- **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss` plugin), shadcn/ui ("new-york" style, copy-paste components)
- **Backend**: Supabase (PostgreSQL + Auth + RLS)
- **Data Fetching**: SWR for client-side caching
- **Forms**: React state and Server Actions; Zod validates server-side
- **Charts**: Recharts
- **Fonts**: Space Grotesk (sans-serif) + Space Mono (monospace) via Google Fonts
- **Icons**: Lucide React
- **Analytics**: Vercel Analytics
- **Package Manager**: pnpm
- **Testing**: Vitest (tests in `lib/**/*.test.ts`)
- **Deployment**: Vercel

## Commands

```bash
pnpm dev            # Start dev server (localhost:3000)
pnpm seed:demo      # Seed a fabricated demo household (local by default; --demo --remote for a hosted project)
pnpm screenshots    # Capture docs/images/ from a running local app
pnpm build          # Production build (fails on TypeScript errors)
pnpm typecheck      # next typegen + tsc --noEmit — type errors only, much faster than a full build
pnpm lint           # ESLint + date contract validation (does NOT type check)
pnpm lint:dates     # Check for risky date patterns (bare new Date() on date-only fields)
pnpm test           # Run vitest tests
pnpm test:watch     # Watch mode tests
```

> **`pnpm lint` does not type check.** It is `eslint . && pnpm lint:dates`. Type errors are caught by `pnpm typecheck` (fast) or `pnpm build` (slow). Run `pnpm typecheck` before every commit that touches a `.ts`/`.tsx` file — a passing lint proves nothing about types.

> **`pnpm typecheck` runs `next typegen` first, and that is not optional.** `next-env.d.ts` is what declares the `*.webp`/`*.png` modules that `next/image` static imports rely on, plus the generated route types. Next writes it, `.gitignore` ignores it, and `tsconfig.json` includes it — so on a fresh clone it does not exist and a bare `tsc --noEmit` fails with `TS2307` on image imports that are perfectly correct. `next typegen` regenerates it in under a second without a full build. If you ever see that error, the types were not generated; do not go looking for a bug in the component.

## Project Structure

```
app/            # Next.js App Router. (dashboard)/ is the protected route group,
                # authenticated at the layout level; api/ the route handlers;
                # auth/ login, sign-up and first-run; about/ the in-app changelog
components/     # One directory per feature area, plus ui/ for the shadcn/ui copies
lib/            # The business-logic layer. actions/ holds the Server Actions;
                # alongside it, helper modules each with their *.test.ts beside them
hooks/          # React hooks
public/         # Static assets served from the root (icons, backdrops)
scripts/        # Dev tooling, invoked through package.json
supabase/       # CLI config and timestamp-named migrations
docs/           # Documentation — docs/README.md indexes it
proxy.ts        # Next.js 16's middleware. Refreshes session cookies; see Auth Guards
```

## Architecture Patterns

### Component Model
- **Server Components by default** (no `"use client"` directive). Fetch data directly via Server Actions.
- **Client Components** only when interactivity is needed (forms, state, event handlers). Mark with `"use client"`.
- **Server Actions** (`"use server"`) are the primary data mutation layer. Located in `lib/actions/`.

### Server Action Pattern
Every server action follows this structure:
1. Create Supabase client: `const supabase = await createClient()`
2. Get authenticated user: `const { data: { user } } = await supabase.auth.getUser()`
3. Validate input with Zod
4. Check permissions (role-based via `getCurrentProfile()`)
5. Execute database query
6. Call `revalidatePath()` after mutations
7. Return `{ success: boolean; error?: string; data?: T }`

### Settings Pattern
Key-value store in `settings` table. Access via `lib/actions/settings.ts`:
- `getSetting(key)` / `getSettingsMap()` - Read settings
- `upsertSetting(key, value)` - Create or update a setting
- Known keys: `user_timezone`, `data_scope`, `privacy_mode`, projection configs

### Supabase Clients
- `lib/supabase/server.ts` - Server-side client (uses cookies, respects RLS). **Use this by default.**
- `lib/supabase/client.ts` - Browser client (singleton). For client components only.
- `lib/supabase/admin.ts` - Service role client (bypasses RLS). **Admin operations only. Never expose to client.**

### State Management
No Redux/Zustand. Use:
- Server Components for initial data load
- SWR for client-side caching/polling
- URL params as source of truth for filters
- React Context for cross-cutting concerns (timezone)

### Auth Guards (Layout) and Session Refresh
There is **no `middleware.ts`** file. The root `proxy.ts` (Next.js 16's rename of middleware — the build prints it as `ƒ Proxy (Middleware)`) refreshes expired Supabase session cookies and forwards them to Server Components and the browser. It makes no authorization decision and does not redirect; the layout remains the auth guard. Do not add auth checks there without revisiting this section. Registration is invite-only: `/auth/sign-up` requires a code issued by an admin, and the role
comes from the invite rather than the form. The first admin is created by the first-run flow at
`/auth/setup`, which is public only while no profile exists and closes for good once the global
setting `setup_completed` is `"true"`.

**There is no confirmation email, and the app sends no email at all.** Confirmation was blocking
unsolicited sign-ups and showing that the applicant controlled the address; invite-only removes the
first, and every invite is bound to an address an admin named, which covers the second. Accounts are
created already confirmed (`email_confirm: true` via the admin client) and signed straight in, by
both the sign-up and first-run paths. Consequences: no SMTP or Supabase URL configuration is needed,
and there is **no password recovery** — `changePassword` requires the current password, so a
forgotten one needs an admin. `/auth/callback` is retained though nothing currently reaches it: it is
the landing route a federated (`signInWithOAuth`) flow would need unchanged.

Auth is enforced at the layout level:
- `app/(dashboard)/layout.tsx` - Calls `getCurrentProfile()`; redirects to `/auth/login` if null. Also loads timezone and data scope.
- `app/(dashboard)/admin/layout.tsx` - Checks `profile.role !== "admin"`; redirects to `/` if not admin.
- `app/(dashboard)/layout.tsx` also sends an admin to `/auth/setup` while `setup_completed` is unset,
  so an interrupted first run is resumable. Households predating the wizard are backfilled by migration 098.

### Data Scope
A `DataScope` toggle (`"all"` | `"mine"`) stored in a cookie (1-year expiration) controls whether users see all household data or only their own records. Implemented via `getDataScope()` / `setDataScope()` in `lib/actions/data-scope.ts`.

### Pending Deletions Flow
Members cannot delete records directly when their effective permission is `request` or `block`.
An own-record `allow` permits direct deletion through the table policy or the resource's
authorization RPC. When the effective permission is `request`:

1. Member calls `requestDeletion(resourceType, resourceId)` which creates a `pending_deletions` row
2. Admin reviews in `/admin/solicitudes` and calls `resolveDeletion(requestId, approve)`
3. If approved, the resource is deleted and status updated. If rejected, only status updated.
Supported resource types: `transaction`, `subscription`, `asset`.

### Auto-Sync
`components/sync/auto-sync-on-load.tsx` fires a non-blocking POST to `/api/sync/all-prices` on dashboard mount. Server-side frequency guards prevent excessive syncing.

### Privacy Mode
A CSS-level privacy toggle (`[data-privacy-mode="on"]`) blurs sensitive financial data in the UI. Controlled via `components/dashboard/privacy-toggle.tsx`.

## Database

### Core Tables (all have RLS enabled)
- **profiles** - User profiles (auto-created on signup via trigger)
- **transactions** - Financial records (expense/income/transfer) with multi-currency amounts
- **categories** - Transaction categories (admin-managed)
- **exchange_rates** - USD exchange rate history (oficial, crypto, tarjeta, mep)
- **crypto_prices** - Cryptocurrency price tracking
- **subscriptions** - Recurring service subscriptions
- **accounts** - Bank/cash/investment accounts; `type='investment'` rows are the carteras behind `/activos`
- **assets** - Positions held inside an investment account
- **investment_movements** - Movement ledger per cartera (deposit/withdraw/buy/sell/expense/income/swap/…)
- **investment_history_corrections** - Audit of applied cartera-history edits/deletions, including linked position and later-operation proposals
- **investment_valuation_snapshots** - Daily cartera valuation history
- **market_prices** - Synced stock/CEDEAR/FCI/bond prices in ARS
- **dual_investments** - Dual investment (Sell High/Buy Low) contracts
- **settings** - Key-value app settings (household-global)
- **user_settings** - Per-user preferences (distinct from the global `settings` table)
- **member_permissions** - Per-member permission grants
- **pending_deletions** - Deletion request queue (member requests, admin approves)
- **pending_edits** - Edit request queue, same approval flow as deletions
- **invites** - Single-use registration codes. Stores the SHA-256 of the code, never the
  plaintext; carries the role, an optional email binding and an expiry. Admin-only under RLS;
  redemption runs server-side via the admin client, so applicants never read the table
- **subscription_categories** - Subscription category taxonomy

### RLS Policy Pattern
SELECT is `authenticated` on every table. INSERT requires `can_write()` (admin or member) and, on most tables, `created_by = auth.uid()`.

UPDATE and DELETE are **not** uniform, and the summary that used to be here ("UPDATE own records, DELETE admin only") was wrong in both halves. What actually holds:

- An **admin** may always update and delete (`is_admin()`).
- A **member** may update and delete their **own** records only where `member_permissions` grants it, which RLS checks via `can_modify_own(resource)` — added by migration `20260922000002`. That function mirrors `resolveEditMode(scope="own")` in `lib/permission-utils.ts`, defaulting to `request` when no row exists, so the database and the application resolve the same grant the same way. RLS is authoritative; the TypeScript decides which flow to offer (direct write, approval request, or nothing).
- **Projected** transactions (`is_projected = true`) are editable by their author with no grant, matching `lib/actions/projected-transactions.ts`, which checks ownership and nothing else.
- Members without the grant request changes via `pending_edits` and `pending_deletions`; an admin resolves them.
- `createAdminClient()` is now used only for genuine **cross-user** writes — a member editing someone else's record, which RLS should and does refuse. It is no longer needed for own-record writes, which is what lets the public demo publish a `member` account with no service-role key.
- **Categories are the exception.** `lib/actions/categories.ts` reads `member_permissions` directly, defaults to `allow` rather than `request`, checks no ownership, and still escalates through the admin client. That inconsistency is deliberate to leave alone for now — see migration `20260922000002`'s header — not a pattern to copy.
- The investments module authorizes mutations and deletions through SECURITY DEFINER RPCs (`_assert_can_mutate_asset`, `delete_investment_asset`, `delete_dual_investment`, `delete_investment_account`, and friends) rather than table policies. The delete RPCs resolve own-record grants with `can_modify_own('asset'|'account')` and keep portfolio cleanup in one transaction.

### Roles
- **admin** - Full access; manages users, settings, all data
- **member** - Creates own records freely. Editing and deleting them directly needs a `member_permissions` grant (`edit_mode = 'allow'`); without it, changes go through the `pending_edits` / `pending_deletions` approval queue. Own projections are editable with no grant.
- **viewer** - Read-only access

### Key Triggers
- `handle_new_user` - Auto-creates profile row on auth.users insert
- `set_first_user_admin` - Promotes first registered user to admin role

### Migrations
SQL migration files live in `supabase/migrations/` using Supabase CLI timestamp naming (`YYYYMMDDHHMMSS_description.sql`). Run `ls supabase/migrations | tail -1` for the latest — don't rely on a count recorded here, it goes stale.
- Run `supabase migration up` to apply **only new/pending migrations** without wiping existing data. Use this for incremental updates.
- Run `supabase db reset` to wipe the DB and replay **all** migrations from scratch. Use this only when you need a completely clean slate (schema changes, testing seed state, etc.). **This destroys all local data.**
- Run `supabase db push` to push new migrations to a remote project.
- See `docs/05-database-migrations.md` for the full migration list and workflow.

## Date Handling (Critical)

This project has a strict date handling contract (see `docs/14-date-handling-contract.md`).

### Rules
- **NEVER** parse `YYYY-MM-DD` strings with `new Date()` - causes off-by-one timezone errors
- **NEVER** use `new Date()` on `transaction_date` fields
- **NEVER** store naive local times as UTC
- **NEVER** use `.getHours()` in components - use `formatDateTimeInTZ()`
- **NEVER** build `YYYY-MM-DD` from `getFullYear()`/`getMonth()`/`getDate()` server-side - that reads the runtime's timezone (UTC on Vercel), not the household's. Use `getDateOnlyInTZ(date, tz)` with `getHouseholdTimezone()`. Client components are exempt; see rule 8 of the date contract and TD-002
- **NEVER** read "the current year" or "the current month" off a bare `Date` server-side - same cause, coarser granularity: in UTC the last three hours of every month already belong to the next one. Use `getDatePartsInTZ(date, tz)`. See TD-003

### Two Field Types
- **DateOnly** (`transaction_date`): `YYYY-MM-DD` string, no timezone conversion needed
- **DateTime** (`transaction_occurred_at`, `created_at`, `renewal_at`, etc.): ISO timestamp with timezone

### Key Helpers (lib/date-utils.ts)
Pure Intl API, no external date library for timezone ops. Run `grep -c "^export function" lib/date-utils.ts` for the count — the number used to be written here and had drifted by two. Key ones:
- `normalizeDateOnly(value)` - Validate/coerce YYYY-MM-DD
- `normalizeTimeHHmm(value)` - Validate HH:mm
- `combineDateOnlyAndTimeToISOString(date, time, timezone)` - Form input to ISO string
- `naiveLocalTimeToUTCISO(date, time, timezone)` - Core TZ-aware converter (DST-safe, two-pass)
- `formatDateTimeInTZ(input, timezone, options)` - Display dates in user's timezone
- `formatDateOnlyCompactAR(value)` - Format date-only for display (no TZ needed)
- `parseFlexibleDateTime(value)` - Accepts YYYY-MM-DD or ISO strings
- `getDatePartsInTZ(date, timezone)` - The year/month/day of an instant in a zone. **`month` is 1-indexed**, unlike `Date#getMonth()`. Use this for "the current year" or "the current month" server-side
- `daysUntilDateTime(value)` / `daysUntilDateOnly(value, now, timezone?)` - Duration calculations. Pass the household timezone from a server caller; omit it in a client component, where the browser's zone is the viewer's

### Timezone Architecture
- User timezone stored in `settings` table (key: `user_timezone`, default: `America/Argentina/Buenos_Aires`)
- `TimezoneProvider` context in `components/providers/timezone-context.tsx`
- Client components: `const timezone = useTimezone()`
- Server actions: Read timezone from settings before date operations

### Guardrail
`pnpm lint:dates` runs `scripts/validate-date-contract.mjs` to catch violations, including
date-only values composed from the runtime timezone. It exempts `"use client"` files and
honours an adjacent `date-contract-allow: <reason>` comment.

## Conventions

### Naming
- Components: `PascalCase` (TransactionForm)
- Functions: `camelCase` (createTransaction)
- Constants: `SCREAMING_SNAKE_CASE` (MAX_FILE_SIZE)
- Files: `kebab-case` (transaction-form.tsx)
- Types/Interfaces: `PascalCase`

### Code Style
- For code comments, follow the surrounding code and task context; the application language rule applies only to user-facing components and texts.
- Import order: React -> Next.js -> third-party -> components -> actions -> types
- Use `[v0]` prefix for debug logs during development (remove before commit)
- Use `logServerError()` / `logClientError()` for error logging
- Use `toast()` (sonner) for user notifications, never `alert()`
- Path alias: `@/*` maps to project root

### Styling
- **Responsive-first**: Design adapts gracefully across the full screen-size spectrum — large desktop monitors, laptops, small notebooks, tablets, and mobile phones. No layout should be designed exclusively for one screen size.
- Use Tailwind utility classes, merged with `cn()` from `lib/utils.ts`, which also holds the badge and colour style helpers
- Semantic tokens: `bg-card`, `text-foreground`, `border-border`
- Use `class-variance-authority` (cva) for component variants
- shadcn/ui components are copy-pasted (not npm installed) in `components/ui/`
- Privacy mode: `[data-privacy-mode="on"]` CSS attribute blurs sensitive values
- Dark/light theme via `ThemeProvider` (localStorage-based, prevents FOUC with inline script)

### Git Conventions
- **Conventional Commits**: `feat:` / `fix:` / `docs:` / `refactor:` / `chore:` / `test:` / `perf:`
  - Breaking changes: append `!` after type (e.g. `feat!:`) or add `BREAKING CHANGE:` footer
- **SemVer rules** (bump `APP_VERSION` in `lib/changelog.ts` AND `version` in `package.json`):
  - `fix:` → **patch** bump (0.4.1 → 0.4.2)
  - `feat:` → **minor** bump (0.4.x → 0.5.0)
  - `feat!:` / `BREAKING CHANGE` → **major** bump (0.x.x → 1.0.0)

> **1.0.0 is reserved.** It marks the point where the project separates "Lux's
> household instance" from "the public-facing project" — not any single
> behavioural change, however large. Do not bump to 1.0.0 for a `feat!` before
> that split exists; if a change feels breaking enough to want the major, raise
> it rather than taking it. A user-visible behaviour change in an app with no
> API consumers is a `feat`, not a `feat!`.
- **Before every PR**: choose the SemVer bump, update the developer-facing `CHANGELOG.md` and the user-facing entry at the top of `lib/changelog.ts`, and bump both `package.json` and `APP_VERSION`. Close the developer `[Unreleased]` section as the dated version and leave a fresh empty `[Unreleased]` above it. This applies to PRs targeting `develop`, not only to promotion to `main`. A PR missing either changelog or either version bump is not ready for review or merge.
- **For every PR**, the version lives in **three** places and all three must agree:
  1. `version` in `package.json`
  2. `APP_VERSION` in `lib/changelog.ts`, plus a new entry at the top of that file's `CHANGELOG` array
  3. The `## [Unreleased]` heading in `CHANGELOG.md`, closed as `## [x.y.z] - YYYY-MM-DD` with a fresh empty `[Unreleased]` above it

  There used to be a fourth — a `**Versión**:` line in the README footer — and it is the one that went stale, sitting on 0.30.0 while the app reported 0.31.0. It was removed in 0.31.1 rather than documented: a version a reader can get from `/about`, the changelog or `package.json` is not worth a fourth place to forget. Do not reintroduce it.

  `pnpm typecheck` prints the `package.json` version, which is a free check that at least that one took. `docs/11-release-notes.md` has the full procedure.
  If publication to `main` happens on a later date, correct the dated changelog entries before that release.
- **Branching**: `develop` is the default branch and where work lands. Feature
  branches start from it, PRs target it, and its Vercel previews are where
  changes get tested. `main` is the release branch: `develop` merges into it
  when a version ships. Both the household's production deployment and the
  public demo project track `main`, so nothing reaches either until a release.
- **Anything that lands on `main` without coming through `develop`** — a hotfix,
  or a one-off merged directly — is backported by merging `main` into `develop`
  in the same sitting. Skipping it leaves `develop` missing a commit that `main`
  already has, and the next release silently reverts it.
- **The public demo and the photography blog share one Supabase project.**
  Before planning a fix or release, assess its effects on both applications'
  database, Auth, Storage, RLS, functions, triggers, and API. Read
  `supabase/demo/README.md` and `docs/05-database-migrations.md`. Do not run
  this repository's `supabase db push` against that shared project or add Home
  Intelligence migration versions to its `schema_migrations`; apply reviewed
  SQL out of band and preserve the blog's migration ledger.
- PRs require review

## Security Checklist
- Always validate inputs server-side with Zod
- Always verify auth in Server Actions (`supabase.auth.getUser()`)
- Always check user role before privileged operations
- Never expose `SUPABASE_SECRET_KEY` to client
- RLS must be active on all tables
- Use `createClient()` (server) by default, `createAdminClient()` only for auth/admin ops

## Environment Variables
`.env.example` is the reference — it documents every variable and why it exists. Copy it: `cp .env.example .env.local`. `.env.local` is gitignored and must be created on each machine.

> **Variable names:** the code reads `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` — **not** the `ANON_KEY`/`SERVICE_ROLE_KEY` names used in Supabase's own docs. See `lib/supabase/client.ts`, `server.ts`, `proxy.ts` and `admin.ts`. Using the Supabase-documented names produces a confusing runtime failure, because the client is constructed with `undefined` as its key.

**For local development** — fill the two keys from `supabase status --output env` after starting the local stack:
```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY from supabase status --output env>
SUPABASE_SECRET_KEY=<SERVICE_ROLE_KEY from supabase status --output env>
```

> **JWT keys — verified working as of CLI v2.116.0:** the local stack sets `GOTRUE_JWT_VALIDMETHODS=HS256,RS256,ES256`, so the values from `supabase status -o env` work as-is — both the HS256 JWTs and the opaque `sb_publishable_`/`sb_secret_` keys, at anon and service_role privilege levels. Use them directly.
>
> Only if a future CLI drops HS256 from `GOTRUE_JWT_VALIDMETHODS` will you see `invalid JWT: signing method HS256 is invalid` at signup. In that case run `node scripts/gen-local-jwt.mjs`, which mints ES256-signed tokens and prints them under the correct variable names. See `docs/10-troubleshooting.md` for the full procedure.

**For production/preview** — managed via the Vercel–Supabase integration (auto-injected per environment):
```
NEXT_PUBLIC_SUPABASE_URL             # Supabase project URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY # Publishable/anon key (public, RLS-protected)
SUPABASE_SECRET_KEY                  # Secret/service-role key (server-only, bypasses RLS)
```

## Local Development Setup
**[`docs/01-getting-started.md`](docs/01-getting-started.md) is the single path
to a running local stack** — prerequisites, the per-platform `DOCKER_HOST`
table, environment variables, first run and demo data. It is one sequence, it
is kept current, and it is what a developer and an agent should both follow.
Do not restate it here; a second copy is how the two disagree.

The three facts worth carrying without opening it:

- **Node 20.9+.** Next.js 16 requires it; the `engines` field enforces it.
- **`supabase start` applies every migration on a fresh checkout.** Never reach
  for `supabase db reset` to set up — it wipes data. Use `supabase migration up`
  to apply pending ones.
- **The variable names are not Supabase's.** See Environment Variables below.

## Documentation
Comprehensive docs in `docs/`:
- `02-architecture.md` - System architecture
- `03-database-schema.md` - Full DB schema reference
- `04-development-guide.md` - Development conventions
- `09-project-context.md` - Project history and decisions
- `11-release-notes.md` - Release process and in-app changelog conventions
- `14-date-handling-contract.md` - Timezone/date contract (critical)

Root-level files:
- `CHANGELOG.md` - Developer-facing changelog (Keep a Changelog format); update alongside `lib/changelog.ts` on every PR

**Documentation rules:**
- All docs live in `docs/`. Root-level exceptions are `README.md`, `AGENTS.md`, `JOURNAL.md`, and `CHANGELOG.md`.
- When working on a feature or refactor, update existing docs first before creating new ones. Only create a new doc file if no existing doc covers the topic.

## AI Agent Guidelines
- **Read before write**: Explore context with glob/grep before making changes
- **Minimal impact**: Edit only necessary files; surgical changes; reuse existing code
- **Scope check**: If changes exceed 3 files or touch DB schema, pause and create a plan
- **Keep docs in sync**: After any feature or refactor, update affected docs in `docs/` before creating new doc files
- **Ask questions**: When design choices are ambiguous or a task needs clarification, ask before proceeding — do not guess and implement
- **No `any` types**: Use proper TypeScript types from `lib/types.ts`
- **Type check before committing**: Run `pnpm typecheck` after touching any `.ts`/`.tsx` file. `pnpm lint` does not type check, so a green lint is not evidence the code compiles
- **No debug logs in commits**: Remove `[v0]` console.logs before committing
- **Test date handling**: Run `pnpm lint:dates` after touching any date-related code
- **Responsive-first**: Never design for a single screen size; solutions must be validated across the full spectrum (large monitor → laptop → notebook → tablet → mobile)

## Implementation rules

- Keep Server Components as the default; add client boundaries for interactivity.
- Follow nearby server actions for authentication, input validation, permission
  checks, error handling, and path revalidation after mutations. Inspect returned
  failures in callers rather than assuming a resolved promise means success.
- Use the cookie-aware server Supabase client by default. Keep service-role
  credentials and the admin client server-side; preserve RLS and authorization.
  Never print or commit environment secrets.
- Preserve the existing layout-level authentication architecture. The root
  proxy.ts refreshes session cookies only; do not move auth checks there incidentally.
- Reuse SWR for client caching, URL parameters for filters, and existing contexts
  for cross-cutting preferences. Respect the all/mine data-scope setting.
- Reuse financial helpers and preserve currency distinctions. For calculation
  changes, cover meaningful edge cases with focused regression tests.
- Keep date-only values canonical as YYYY-MM-DD; never parse them with
  new Date("YYYY-MM-DD"). Use lib/date-utils.ts. Convert entered local date/time
  with combineDateOnlyAndTimeToISOString and the user's explicit IANA timezone;
  display timestamps with formatDateTimeInTZ and the configured timezone.
- Follow existing formatting and @/ imports. Avoid unrelated refactors,
  dependency upgrades, or documentation rewrites.

## Verification

Commands declared in package.json:

```sh
pnpm dev           # Development server
pnpm seed:demo     # Seed demo data. Local by default; --demo --remote targets a hosted project that has no accounts yet
pnpm screenshots   # Capture screenshots to docs/images/ (needs the app running)
pnpm typecheck     # TypeScript check (runs next typegen first — see the note above)
pnpm lint          # ESLint plus date-contract validation
pnpm lint:dates    # Date-contract validation alone
pnpm test          # Vitest, lib/**/*.test.ts
pnpm test:watch    # Interactive test watcher
pnpm build         # Production build
pnpm start         # Serve a production build
```

Lint does not type-check. Run type checking for TypeScript changes and before
committing them. Use focused tests for affected behavior, lint for code changes,
and a build when the change warrants integration verification. Documentation-only
changes need content and diff checks, not application tests. Report the checks
actually run and any failures or missing verification; do not infer deployment
health or applied migrations from local checks.

## Work log and delivery

After each repository task, prepend a dated entry below the JOURNAL.md title,
keeping the newest entry first. Record what changed, what was verified and how,
what remains open, what was ruled out and why, and the files that matter.
Preserve existing entries. Above roughly 40 entries, retain the latest 15 in full
and summarize older entries without losing decisions or recorded failures.
Use one journal: migrate a legacy BITACORA.md instead of starting a second log.

Update affected documentation when behavior changes; do not create unsolicited
documentation. For release work, check the existing version and changelog
conventions. Commit messages explain what changed and why. Do not commit, push,
or deploy unless the task authorizes it.

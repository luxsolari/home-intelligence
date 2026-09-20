# Demo deployment

The public demo is **this same application**, deployed as its own Vercel project,
pointed at a different Supabase project, with `NEXT_PUBLIC_DEMO_MODE=true`.

Nothing in this directory is a migration. `supabase/migrations/` runs against
every instance including the household's production database, and none of this
belongs there. These files are applied by hand, to the demo project only.

## The published account is a viewer, and that is the whole design

One account is published. It is a **`viewer`**, and that single fact is what
makes the rest safe:

- `can_write()` returns true only for `admin` and `member`, and every write
  policy in the schema requires it. A viewer cannot insert or update any table,
  and cannot upload to storage.
- **The deployment therefore needs no service-role key.** That is the point. A
  `member` demo could not avoid one: `lib/actions/transactions.ts` routes member
  writes through `createAdminClient()` on purpose, because RLS blocks the
  cross-user edits `member_permissions` permits. So a writable public account
  would mean an anonymous visitor's writes running with a key that can reach
  every table in the project — including, if the demo is co-located, someone
  else's.

What a viewer can still change is its own `profiles` row (`profiles_update_own`
is `auth.uid() = id`, not gated on `can_write()`) and its own `user_settings`.
That is a display name and some preferences. `02-reset-job.sql` puts them back.

The trade is honest: visitors can look but not try. Buying "try it out" costs a
service-role key in a public deployment, which was judged too expensive.

## The files

- `01-restrict-demo-account.sql` — **optional, and unnecessary as things stand.**
  It denies the demo account storage writes, which `can_write()` already does for
  a viewer. Kept for the case where the account is promoted to `member`.
- `02-reset-job.sql` — hourly cleanup via `pg_cron`, **inside** Postgres, so no
  key and no scheduled worker need to exist outside the database to run it. It
  sweeps every table the demo account could own, not just the two a viewer can
  touch, so promoting the account later cannot quietly leave a gap.

## Install

Both steps that follow need credentials that should live on a workstation and
not in a chat log, so they are run by hand:

```bash
# 1. schema — use the CLI, not a hand-applied dump. It records every version in
#    supabase_migrations.schema_migrations, so a later `db push` is a no-op
#    rather than an attempt to replay all 98 migrations onto a live project.
supabase link --project-ref <demo-project-ref>
supabase db push

# 2. seed. Needs the secret key because it creates users and bypasses RLS —
#    a one-off run from a workstation, never a value stored in a deployment.
NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SECRET_KEY=… pnpm seed:demo --demo --remote
```

`--remote` is a narrow hatch, not an off switch: it is refused unless the target
project has no accounts yet, and `--reset` is refused alongside it, so seeding
over a database that already holds a household stays impossible.

Then, with only the project reference needed:

```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
\i 02-reset-job.sql          -- and 01-… only if the account is ever a member
```

## Vercel project

Separate project, so it never shares configuration with the household instance
or with anything else in the Supabase project:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | the demo project's URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | its publishable key — RLS-bound, safe in a browser |
| `NEXT_PUBLIC_DEMO_MODE` | `true` |

**`SUPABASE_SECRET_KEY` is deliberately absent.** Leaving it out is the security
property, not an oversight. What that costs, precisely:

- `/auth/sign-up` and `/api/sync/*` construct the admin client and will fail.
  Both fail closed, and neither belongs on a demo — registration is meaningless
  there, and price syncing from a public page spends an external API's rate limit
  on every stranger's visit. Demo mode already disables the sync that runs on
  load.
- Nothing a viewer can reach needs it. That was checked rather than assumed:
  `/api/cotizaciones/crypto` was the one read route that escalated, and it was
  changed to the cookie-aware client, since it only reads a setting that
  `settings_select_all` already grants to any authenticated caller.

## Rollback

Everything the finance schema adds is disjoint from anything else in the project
— verified table by table, function by function, type by type — so removal
touches nothing that was already there:

```sql
SELECT cron.unschedule('reset-demo-data');
DROP SCHEMA demo CASCADE;
DROP FUNCTION IF EXISTS public.is_demo_account();  -- only if 01-… was applied
-- then drop the finance tables, functions and types, and the avatars bucket
```

Re-check for collisions before trusting that list on a project whose contents
have changed since.

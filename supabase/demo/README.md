# Demo deployment

The public demo is **this same application**, deployed as its own Vercel project,
pointed at a different Supabase project, with `NEXT_PUBLIC_DEMO_MODE=true`.

Nothing in this directory is a migration. `supabase/migrations/` runs against
every instance including the household's production database, and none of this
belongs there. These files are applied by hand, to the demo project only.

## Why these files exist

The demo publishes one `member` account, so visitors can add records rather than
only look. That account cannot touch the seeded household: `member_permissions`
defaults to `others_admin_edit_mode = 'block'` and `others_member_edit_mode =
'request'`, and the seed is authored by the admin and member accounts, not the
demo one. An edit attempt becomes a pending request; a deletion needs an admin
who never logs in. So the seed is protected by the schema rather than by
convention, and cleanup is only ever "delete what the demo account created".

Two things the app cannot enforce on its own:

- `01-restrict-demo-account.sql` stops the demo account writing to storage.
  `can_write()` is true for members, so without it a visitor could upload
  arbitrary images. The UI hides the control in demo mode, but the anon key is
  in the browser and the storage API can be called directly — this policy is the
  boundary, not the hidden button.
- `02-reset-job.sql` schedules the hourly cleanup with `pg_cron`, **inside**
  Postgres. That is the point: no service-role key and no scheduled worker need
  to exist outside the database to run it.

## Install

Against the demo project, in order:

```sql
-- 1. the 98 migrations from supabase/migrations/, oldest first
-- 2. then:
CREATE EXTENSION IF NOT EXISTS pg_cron;
```

```bash
# 3. seed the household plus the published account
NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SECRET_KEY=… pnpm seed:demo --demo
```

```sql
-- 4. then, in this order
\i 01-restrict-demo-account.sql
\i 02-reset-job.sql
```

Step 3 runs against a remote project, so it will not pass the script's localhost
guard as written — seed a local stack and restore, or relax the guard
deliberately and temporarily for that one run. The guard exists because this
script bypasses RLS; do not remove it.

## Vercel project

Separate project, so it never shares configuration with the household instance
or the blog:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | the demo project's URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | its publishable key |
| `SUPABASE_SECRET_KEY` | its secret key — see the warning below |
| `NEXT_PUBLIC_DEMO_MODE` | `true` |

> **The secret key cannot be omitted.** A member's writes go through the
> service-role client by design — `lib/actions/transactions.ts` selects
> `createAdminClient()` when `profile.role === "member"`, because RLS blocks the
> cross-user edits that `member_permissions` allows. So the demo's writes, made
> on behalf of anonymous visitors, run with a key that can reach every table in
> that project. No table name in the codebase comes from user input, so the app
> itself cannot be steered at another tenant's tables; the exposure is the key
> leaking from the deployment, not being misused through the app. Weigh that
> before co-locating the demo with anything you care about.

## Rollback

Everything the finance schema adds is disjoint from anything else in the project
— verified table by table, function by function, type by type. So removal is
mechanical and touches nothing that was already there:

```sql
SELECT cron.unschedule('reset-demo-data');
DROP SCHEMA demo CASCADE;
DROP FUNCTION IF EXISTS public.is_demo_account();
-- then drop the finance tables, functions and types, and the avatars bucket
```

Re-check for collisions before trusting that list on a project whose contents
have changed since.

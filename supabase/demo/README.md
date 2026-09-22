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
That is a display name and some preferences. `04-baseline-reset.sql` puts them back.

The trade is honest: visitors can look but not try. Buying "try it out" costs a
service-role key in a public deployment, which was judged too expensive.

### The other three accounts are the part that is easy to get wrong

The seed also creates `ana` (**admin**), `bruno` (**member**) and `clara`
(viewer), because the household needs authors — the transaction list shows who
recorded what. On a local stack all three share `demo-1234`, and the README
publishes it.

That password must not work on a public demo. The original reason was the reset
job: it deleted rows `WHERE created_by = demo_id` and nothing else, so a visitor
signed in as `ana` could delete the household and the hourly job would not
restore a single row.

`04-baseline-reset.sql` removes that particular argument — a baseline restore
*would* bring the household back, whoever deleted it. Three reasons to keep those
passwords private survive it, and they are about what a restore does not cover:

- **`settings` is not in the managed set.** It is admin-only, so no visitor can
  reach it while no admin account is published — which is exactly the property
  being protected. Resetting it would also fight the seed, which upserts every
  key it owns.
- **An invite can outlive the window.** `invites` is restored, so an unused code
  disappears within the hour; a code *redeemed* inside that hour has already
  created an `auth.users` row, and the reset reports a profile it does not
  recognise rather than deleting it (that means deleting an auth user, which is
  `03-clear-seed.sql`'s job).
- **A restore is not a substitute for authorization.** Up to an hour of a
  defaced public demo is still a defaced public demo.

So `--demo` gives those three a random password, generated in-process, used once
and never printed. Nothing needs to log in as them afterwards. If you do, re-run
the seed.

## The files

- `01-restrict-demo-account.sql` — **optional, and unnecessary as things stand.**
  It denies the demo account storage writes, which `can_write()` already does for
  a viewer. Kept for the case where the account is promoted to `member`.
- `02-reset-job.sql` — **superseded by `04`; do not apply.** Kept for history,
  with a guard that refuses to run once `04` is installed. It deleted by creator,
  which only works while the published account owns nothing at baseline, and its
  avatar cleanup did a direct `DELETE` on `storage.objects` — which Supabase
  forbids. `cron.job_run_details` recorded **28 failures out of 29 runs**: it had
  not reset anything since 2026-09-21, and nothing surfaced that, because nobody
  reads a cron log.
- `04-baseline-reset.sql` — hourly **restore to a captured baseline** via
  `pg_cron`, **inside** Postgres, so no key and no scheduled worker need to exist
  outside the database. Additions, edits and deletions are all handled by one
  rule, so it keeps working when the published account owns seeded data. It
  refuses to run on an empty baseline or after a schema change rather than
  half-restoring, and `demo.baseline_drift()` answers "does the demo match its
  baseline" without running a reset.
- `03-clear-seed.sql` — empties the seeded household so the seed can run again.
  It refuses outright if the database holds any profile the seed did not create,
  and the whole thing is one transaction, so a refusal deletes nothing. Needed
  because `--remote` and `--reset` are refused together on purpose: re-seeding a
  demo is a deliberate act, not a flag.

## Install

Both steps that follow need credentials that should live on a workstation and
not in a chat log, so they are run by hand:

**The schema is applied as plain SQL, not with `supabase db push`.** If the demo
project already carries another project's migrations — as it does when the demo
is co-located with something else — the CLI sees them as foreign and offers to
mark them reverted, which would break *that* project's next push.
`supabase_migrations.schema_migrations` is one namespace per project, and two
repos cannot both own it. So ours stays untracked there, and `db push` from this
repo must never be aimed at that project.

Seeding:

```bash
# On the branch that has the script — `seed:demo` does not exist on main until
# the demo work is merged.
git checkout <branch> && pnpm install

# Both variables on the SAME line as the command. They take precedence over
# .env.local, so the file does not need editing and cannot silently redirect
# the run at the wrong project.
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=<secret> \
  pnpm seed:demo --demo --remote
```

Writing them on their own lines first does not work: a bare `FOO=bar` sets a
shell variable that is never exported, so the script would fall back to
`.env.local` and target whatever that points at.

`--remote` is a narrow hatch, not an off switch: it is refused unless the target
project has no accounts yet, and `--reset` is refused alongside it, so seeding
over a database that already holds a household stays impossible.

**Re-seeding** an already-seeded demo therefore takes two steps, not a flag —
clear it first, then seed as above:

```bash
psql "$DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/demo/03-clear-seed.sql
```

Then, with only the project reference needed:

```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
\i 04-baseline-reset.sql     -- and 01-… only if the account is ever a member
```

Then, **against a freshly seeded demo and only then**, capture the baseline the
hourly job restores to:

```sql
SELECT demo.capture_baseline();
```

Order matters. Capturing from a demo a visitor has already altered bakes their
changes in as the new baseline, and there is nothing to detect that afterwards.
Until it is captured the job refuses to run — deliberately, since a reset that
cannot restore must not delete — so the window is safe but not silent: the
failures show up in `cron.job_run_details`.

Verify with `SELECT * FROM demo.baseline_drift();` — every row should read
`matches = true` on a freshly captured demo.

## Vercel project

Its **own** project, not an environment of the household one. Same repository,
different project: that is what keeps the demo off the preview URLs used for
ordinary development and off the household's production.

Create it from `luxsolari/home-intelligence` and then set four things. Three of
them are the reason it is a separate project at all, and the second is the one
that silently ruins the demo if missed.

1. **Production branch: `main`.** The demo is the shipped project, not a branch.
2. **Vercel Authentication: off.** New projects inherit the team default, which
   here is on (`all_except_custom_domains`) — and a `.vercel.app` URL is not a
   custom domain, so the "public" demo would sit behind a Vercel login wall.
   Settings → Deployment Protection → Vercel Authentication → Disabled, or
   `vercel project protection disable <project> --sso`. Over the API it is
   `"ssoProtection": null`.
3. **Preview deployments: disabled.** Both projects watch the same repository,
   so without this every push to every branch builds twice and produces demo
   previews nobody asked for. It is **Settings → Environments → Preview →
   Branch Tracking**, toggled off — not under Git, where you would look first.
   Over the API it is `previewDeploymentsDisabled: true` on the project.
4. **Node.js 24.x**, matching the household project, so the two builds cannot
   drift apart for reasons nobody is tracking.

Environment variables, on **Production** only:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | the demo project's URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | its publishable key — RLS-bound, safe in a browser |
| `NEXT_PUBLIC_DEMO_MODE` | `true` |

All three are **Config**, not Secret. Vercel refuses to save a `NEXT_PUBLIC_*`
variable as a secret, and it is right to: secrets are write-only, while a
`NEXT_PUBLIC_*` value is inlined into the browser bundle at build time, so the
two cannot both be true. The publishable key is not a secret — it identifies the
project and carries no privileges of its own, because every table is behind RLS.
It is readable in the page source of any Supabase app.

Set them **before the first production deploy if you can**. `NEXT_PUBLIC_*` is
inlined at build time, so adding them to a project whose deployment already
exists changes nothing until that deployment is rebuilt — and a push to a
feature branch only produces a preview, which does not replace production. Use
Deployments → Redeploy on the production deployment, or push to the production
branch. Without the variables the app throws from `lib/supabase/server.ts` and
every request is a 500.

Do **not** connect the Vercel–Supabase integration to this project. It would
inject the variables for whichever Supabase project it is attached to, including
a secret key, which is exactly what the next section says to leave out.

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

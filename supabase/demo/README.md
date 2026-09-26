# Demo deployment

The public demo is **this same application**, deployed as its own Vercel project,
pointed at a different Supabase project, with `NEXT_PUBLIC_DEMO_MODE=true`.

Nothing in this directory is a migration. `supabase/migrations/` runs against
every instance including the household's production database, and none of this
belongs there. These files are applied by hand, to the demo project only.

## Two published accounts, and no service-role key

`bruno@ejemplo.com` (**member**) and `clara@ejemplo.com` (**viewer**) are
published, both on `demo-1234`. A visitor can actually try the application as
Bruno — create, edit and delete their own records, and see the approval flow for
anything belonging to someone else — and Clara is there for the read-only view.

**The property to protect is that the deployment still needs no service-role
key.** A key in a public deployment bypasses RLS on every table in the project,
including the unrelated application this one is co-located with; no amount of
application-level care compensates for that.

It used to be impossible to publish a member and keep that property. This
README said so, and it was right at the time: `lib/actions/transactions.ts`
routed member writes through `createAdminClient()` because RLS made UPDATE and
DELETE `is_admin()`, and `deleteTransaction` used the admin client
unconditionally, for admins too. Two things changed:

- **Migration `20260922000002`** lets a member's own-record UPDATE and DELETE
  pass RLS directly, gated on `member_permissions` via `can_modify_own()`. The
  admin client is now reached only for genuine cross-user writes.
- **`04-baseline-reset.sql`** restores the whole household to a captured
  baseline every hour, rather than deleting rows the published account created.
  That is what makes it safe to publish a persona that *owns* seeded data —
  Bruno authors 128 of the 287 seeded transactions.

So the trade is no longer "look but do not try". What is still withheld is the
admin account; see below.

### What the demo's permissions allow

Seeded by `--demo` as global rows (`user_id IS NULL`):

| Resource | Own | Someone else's |
|---|---|---|
| transaction, subscription, account, asset | `allow` | `request` |
| category | `block` | `block` |

Categories are blocked rather than allowed for two reasons: they are
admin-managed taxonomy, and `lib/actions/categories.ts` still escalates through
the admin client — which a demo deployment has no key for. A visitor clearing the
taxonomy would also spoil the demo until the next reset.

### The other three accounts are the part that is easy to get wrong

The seed also creates `ana` (**admin**), `bruno` (**member**) and `clara`
(viewer), because the household needs authors — the transaction list shows who
recorded what. On a local stack all three share `demo-1234`, and the README
publishes it.

Bruno and Clara keep it and are the published accounts. **Ana does not**, and
that is the one credential still withheld.

The original reason was the reset job: it deleted rows `WHERE created_by =
demo_id` and nothing else, so a visitor signed in as `ana` could delete the
household and the hourly job would not restore a single row.

`04-baseline-reset.sql` removes that particular argument — a baseline restore
*would* bring the household back, whoever deleted it. Three reasons to keep
**Ana's** password private survive it, and they are about what a restore does not
cover:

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

So `--demo` gives **Ana** a random password, generated in-process, used once and
never printed, and her `auth.users` row is additionally banned on the demo
project (`banned_until` ~100 years out, the same convention `deactivateUser()`
uses). The ban is the part that does not depend on the password having stayed
secret, and the baseline restore does not touch `auth.users`, so it survives every
reset. Nothing needs to log in as her; re-run the seed if you ever do.

## The files

- `01-restrict-demo-account.sql` — **required.** It denies the published accounts
  the two things the hourly reset cannot undo.

  **Storage writes.** This was optional while the only published account was a
  viewer, for whom `can_write()` is false; Bruno is a member, so it is now the
  only thing standing between a visitor and arbitrary uploads into a bucket in a
  project that also hosts a personal blog. `storage.protect_delete()` refuses a
  direct DELETE on `storage.objects` and `pg_cron` cannot call the Storage API,
  so prevention is the whole control.

  **Their own password and address**, via a `BEFORE UPDATE` trigger on
  `auth.users`. `changePassword` only asks for the current password, and the demo
  prints it on its own login page — so any visitor could set a new one and lock
  out every visitor after them, for good, since `auth.users` is outside the
  baseline. The trigger rather than the server action is the control because a
  visitor holding a session holds a JWT, and GoTrue's `PUT /auth/v1/user` never
  touches this application. It raises only on a real change to
  `encrypted_password` or `email` for an address in `demo_account_emails()`;
  sign-in bookkeeping and every non-demo account — including the owner's, since
  this `auth.users` is shared with the blog — pass straight through.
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
\i 01-restrict-demo-account.sql   -- required: Bruno is a member and can upload
\i 04-baseline-reset.sql
```

Then, **against a freshly seeded demo and only then**, capture the baseline the
hourly job restores to:

```sql
SELECT demo.capture_baseline();
```

When adding `investment_history_corrections`, first apply the reviewed
`20260926031155_investment_history_corrections.sql` to this shared project as
plain SQL. Reinstall `04-baseline-reset.sql` so `demo.managed_tables()` includes
the audit table, then capture a clean baseline with the call above. Deploy the
new editor only after `demo.baseline_drift()` reports no drift. Keep the blog's
`schema_migrations` ledger untouched.

Order matters. Capturing from a demo a visitor has already altered bakes their
changes in as the new baseline, and there is nothing to detect that afterwards.
Until it is captured the job refuses to run — deliberately, since a reset that
cannot restore must not delete — so the window is safe but not silent: the
failures show up in `cron.job_run_details`.

Verify with `SELECT * FROM demo.baseline_drift();` — every row should read
`matches = true` on a freshly captured demo.

## Migrating a demo that was already seeded

`scripts/seed-demo.mjs` governs a **fresh** seed. A demo project seeded before the
two-account change still carries the old arrangement, and nothing in the
application will tell you: the login page reads its credentials from
`lib/demo.ts`, so it advertises Bruno and Clara the moment the code deploys,
while the database still has them on the unguessable household password. The
symptom is "credenciales incorrectas" against the exact pair printed on screen.

Either re-seed from scratch (`03-clear-seed.sql`, then
`pnpm seed:demo --demo --remote`, then recapture the baseline), or bring the
existing project forward in place:

```sql
-- 1. Publish the two personas. pgcrypto is already installed on Supabase;
--    GoTrue stores bcrypt, which is what gen_salt('bf') produces.
update auth.users
   set encrypted_password = crypt('demo-1234', gen_salt('bf', 10)),
       updated_at = now()
 where email in ('bruno@ejemplo.com', 'clara@ejemplo.com');

-- 2. Verify rather than assume. This is the same check GoTrue performs:
--    re-hash the candidate using the stored hash as the salt.
select email, encrypted_password = crypt('demo-1234', encrypted_password) as ok
  from auth.users where email in ('bruno@ejemplo.com', 'clara@ejemplo.com');

-- 3. Make the admin unusable rather than merely unpublished.
update auth.users
   set banned_until = now() + interval '876000 hours'
 where email = 'ana@ejemplo.com';

-- 4. The permissions --demo now seeds. Skip any row that already exists.
insert into public.member_permissions
  (user_id, resource_type, edit_mode, others_member_edit_mode, others_admin_edit_mode)
values
  (null, 'transaction',  'allow', 'request', 'block'),
  (null, 'subscription', 'allow', 'request', 'block'),
  (null, 'account',      'allow', 'request', 'block'),
  (null, 'asset',        'allow', 'request', 'block'),
  (null, 'category',     'block', 'block',   'block');

-- 5. Retire the old single viewer. It owns nothing, so nothing cascades.
delete from auth.users where email = 'demo@ejemplo.com';
```

Then apply `01-restrict-demo-account.sql` (now required, not optional) and
`04-baseline-reset.sql`, and **recapture the baseline last**, after every change
above — `demo.capture_baseline()` snapshots `profiles`, so deleting an account
before capturing is what keeps `demo.baseline_drift()` reading clean.

> **Order matters now.** Step 1 is a password `UPDATE`, and once
> `01-restrict-demo-account.sql` is applied the credential trigger refuses it.
> Running the block before `01`, as written above, is fine. To reset a demo
> password *afterwards*, open the trigger for one transaction:
>
> ```sql
> begin;
>   set local demo.allow_credential_change = 'on';
>   update auth.users
>      set encrypted_password = crypt('demo-1234', gen_salt('bf', 10)),
>          updated_at = now()
>    where email = any (public.demo_account_emails());
> commit;
> ```
>
> `ALTER TABLE ... DISABLE TRIGGER` is not an option: `supabase_auth_admin` owns
> `auth.users` and `postgres` is not a member of it. A fresh `pnpm seed:demo`
> needs none of this — it creates users through the admin API, and the trigger is
> `BEFORE UPDATE` only.

`auth.users` is deliberately outside the baseline, so passwords and the admin ban
survive every reset rather than being restored away. That property is also what
made a visitor's password change permanent, which is why the credential trigger
in `01` exists: nothing restores `auth.users`, so nothing may corrupt it.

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
- Nothing a published account can reach needs it. Own-record writes pass RLS
  since migration `20260922000002`; only cross-user writes escalate, and the
  demo's `member_permissions` leave those at `request`. That was checked rather
  than assumed:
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

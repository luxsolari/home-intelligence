# Journal

## 2026-09-24 — Activos deletion honors own-record overrides

- The settings image shows Romina has `allow` for her own records across the resource types. The cause was in the investment deletion routes: members were sent to `requestDeletion` unconditionally, while that helper did not resolve the own-record override.
- Added authenticated deletion RPCs for positions, closed dual-investment contracts, and investment accounts. Each checks the JWT actor and the matching `can_modify_own('asset'|'account')` permission. Cartera cleanup now runs in one transaction and leaves its protected opening-balance row to the account trigger.
- The application now resolves `allow` / `request` / `block` before choosing direct deletion, approval, or denial. Admin approval uses the same investment RPCs; the dialogs distinguish direct deletion from an approval request.
- Added migration `20260924000001_investment_delete_permissions.sql` and updated the architecture, permission, and release notes. The public changelog records the change under “En preparación”; v0.35.0 remains the current version.
- Verified locally: `supabase migration up --local` applied the pending own-record RLS migration and this migration without resetting the database. Rollback-only SQL scenarios passed for own asset allow, asset/account request denial, own cartera cleanup, own closed-dual allow, dual request denial, the linked-asset guard, and cartera deletion with a nonzero opening balance. Follow-up counts showed no synthetic rows remained; all three RPCs exist. All 247 Vitest tests, full ESLint, the date-contract check, TypeScript, the production build, and `git diff --check` passed. The build needed network access for the app's Google Fonts. The `pnpm typecheck` wrapper stopped before TypeScript because it tried to replace `node_modules` without a TTY; local `next typegen` and `tsc --noEmit` passed directly.
- Still open: the browser-driven Next Server Action flow was not exercised; the hosted database was not touched.
- Files that matter: `lib/actions/investments.ts`, `lib/actions/pending-deletions.ts`, `supabase/migrations/20260924000001_investment_delete_permissions.sql`, `components/activos/`, `app/(dashboard)/activos/`, `app/about/page.tsx`, and `lib/changelog.ts`.

## 2026-09-24 — Promote 0.35.0 and backport main history

- PR #154 merged the button-feedback work into `develop` as `c8dd93a`; release PR #155 merged `develop` into `main` as `73c2c4d`. The release diff contained no migration or schema change, and the tested feature-branch tree matched `develop` exactly.
- Both Vercel production projects, `home-intelligence` and `home-intelligence-demo`, reached READY on `73c2c4d`. Each live `/about` and `/auth/login` returned HTTP 200, displayed v0.35.0, and produced no browser page errors. The preview check, local type check, lint, 247 tests, and production build had passed before promotion.
- This branch fast-forwarded from `develop` to the `main` merge commit so the release history can be brought back to `develop` by PR. No application files changed in the backport; this entry records the release evidence.
- Still open: authenticated long-running actions were not exercised on production. If the release needs rollback, use the prior READY Vercel deployments; there is no database migration to reverse. Files that matter: `JOURNAL.md`, `package.json`, `lib/changelog.ts`, and `CHANGELOG.md`.

## 2026-09-24 — Prepare 0.35.0 for button feedback

- Lux asked whether the broad new button behavior should bump the version. Chose 0.35.0 as a minor user-visible feature rather than 0.34.1 as a narrow patch. `package.json`, `APP_VERSION`, the first public `CHANGELOG` entry, and the closed developer changelog section now agree; a fresh empty `[Unreleased]` remains above.
- Moved the public button note from the temporary "En preparación" section into the dated 0.35.0 entry and removed that now-empty mechanism. The release is prepared on the PR branch against `develop`; `main` has not been changed. If publication happens after 2026-09-24, the release date must be corrected before promotion to `main`.
- Verified: version consistency check, TypeScript, ESLint, date contract, all 247 Vitest tests, and production build passed. Production `/about` at 1280 px and 375 px showed v0.35.0, "Señal de Vida", and the button entry, with no duplicate upcoming section, overflow, or browser page errors. No migration is in the PR.
- Files that matter: `package.json`, `lib/changelog.ts`, `CHANGELOG.md`, `app/about/page.tsx`, and `docs/11-release-notes.md`.

## 2026-09-24 — User-facing pending-button note stays unreleased

- Added the button feedback change to `UNRELEASED_CHANGES` in `lib/changelog.ts` and displayed it in a separate "En preparación" section on `/about`. `APP_VERSION` and the dated release history remain at 0.34.0; the stats now say "Cambios publicados" so they do not imply the upcoming item was released.
- Updated the release notes procedure to move upcoming user-facing entries into a dated `CHANGELOG` version and clear the pending list when publishing.
- Verified: `next typegen` + TypeScript, focused ESLint, all 247 Vitest tests, and the production build passed. The production `/about` page showed the new entry and v0.34.0 as current at 1280 px and 375 px; no horizontal overflow or browser page errors. No database or auth path changed.
- Open: move the entry into the next release and empty `UNRELEASED_CHANGES` then. Files that matter: `lib/changelog.ts`, `app/about/page.tsx`, and `docs/11-release-notes.md`.

## 2026-09-24 — Pending spinners rotate in both motion modes

- PR preflight: `next typegen` + `tsc --noEmit`, ESLint, the date-contract check, all 247 Vitest tests, and the production build passed on 2026-09-24. The PR contains no database migration; authenticated long-running actions remain outside browser verification.
- Diagnosed the still-spinner report against computed browser styles. With normal motion, the page-level spinner used `button-working-spin` and the shared icon used Tailwind `spin`; with reduced motion, the page CSS set `animation: none` and `motion-safe:animate-spin` did not apply. This reproduced the static spinner without assuming the user's system setting.
- Removed those two reduced-motion stops and set both paths to a 650 ms rotation, making movement visible within the 450 ms minimum click state. The accessible pending label and button dimensions are unchanged.
- Verified in browser contexts set explicitly to normal and reduced motion: both spinner paths reported a 0.65 s animation and their computed transforms changed over 160 ms; no page errors appeared. TypeScript, ESLint, and diff checks are recorded with this task below. Open: no authenticated action was exercised in the browser.
- Files that matter: `components/ui/pending-indicator.tsx`, `app/globals.css`, `docs/04-development-guide.md`, and `CHANGELOG.md`.

## 2026-09-24 — Reconciled the original button inventory

- The original 225 `rg` matches were 203 JSX opening controls and 22 imports or closing tags: 150 shared `Button`, 40 native `<button>`, and 13 `AlertDialogAction`.
- The current JSX still has 203 corresponding controls: 147 direct shared buttons, 8 `Button asChild` links, 35 native buttons, and 13 confirmation actions. Five native buttons moved to the shared component. Static checks found no unmatched `asChild` target or missing feedback provider/indicator path.
- Verified an `asChild` link on the local auth-error page: the 16 px spinner appeared without changing button width, the second click was blocked, state reset after 450 ms, and the browser reported no page errors. This is a coverage audit, not an authenticated click-through of every conditional control; immediate navigation can remove a control before its brief animation is visible.
- No application code changed in this audit. Files that matter: `components/ui/button.tsx`, `components/ui/button-feedback.tsx`, `components/ui/alert-dialog.tsx`, `components/ui/pending-indicator.tsx`, and `app/layout.tsx`.

## 2026-09-24 — Spinner-only feedback fits narrow controls

- Replaced the visible "Procesando…" text with a centered spinner in shared buttons, confirmation actions, dropdown actions, and the page-level button feedback. The original children stay in layout while hidden, so button width does not change during the pending state. "Procesando…" remains available as an accessible label.
- The page-level spinner now inherits the button's live text color while its visible text is hidden. A browser check caught poor contrast when theme and submit were activated together; this keeps the spinner legible after that theme change. Removed redundant changing labels in the avatar and sign-out controls.
- Verified: TypeScript, ESLint, the date-contract check, `git diff --check`, and all 247 Vitest tests passed. On the local login page at 1280 px and 375 px widths, the spinner was 16 px within a 28 px theme button, submit width stayed unchanged, there was no mobile horizontal overflow, and the browser reported no page errors. The form's required-field validation still ran. Authenticated action dialogs were not exercised in the browser.
- Ruled out visible dots: the existing spinner provides one consistent indicator at a fixed size. Files that matter: `components/ui/pending-indicator.tsx`, `components/ui/button.tsx`, `components/ui/button-feedback.tsx`, `components/ui/alert-dialog.tsx`, `components/ui/dropdown-menu.tsx`, `app/globals.css`, `components/perfil/avatar-crop-dialog.tsx`, `components/layout/sidebar-user.tsx`, `docs/04-development-guide.md`, and `CHANGELOG.md`.

## 2026-09-24 — Pending feedback for long-running button actions

- Shared `Button` now shows a minimum 450 ms click state, locks promise-returning clicks until settlement, observes server-action form submissions, and accepts an explicit `pending` flag for client-managed form state. The visible state uses the Spanish label "Procesando…" with a pulsing spinner; icon buttons retain a screen-reader label.
- Wired existing pending flags across save, search, export, account, asset, subscription, settings, and admin actions. Confirmation actions keep their dialog open until the click promise settles. Sign out, data-scope controls, and filter navigation also expose pending feedback. The category defaults editor now returns its save promise to the button rather than closing immediately.
- The first pass narrowed "all buttons" to async actions. Corrected that scope: `ButtonFeedback` adds a short pulse and repeat-click guard for native buttons and library-rendered button controls, while `Button` handles its own short pulse. Dropdown menu items now retain their menu and pending state while an async click runs. Existing server-side authorization and mutation paths were not changed.
- Verified: `next typegen` plus `tsc --noEmit`, ESLint, date-contract validation, `git diff --check`, and 247 Vitest tests after the broader click change. On the live local login page, a native button blocked a second click, showed the pulsing "Procesando…" label, and reset after 450 ms; the login submit button showed the same feedback while browser validation still rejected empty required fields. No page errors appeared. The production build stopped while fetching Google Fonts because network access was unavailable. Authenticated pages and long server actions were not exercised in the browser.
- Files that matter: `components/ui/button.tsx`, `components/ui/button-feedback.tsx`, `components/ui/alert-dialog.tsx`, `components/ui/dropdown-menu.tsx`, `app/layout.tsx`, `app/globals.css`, affected action controls under `components/`, `docs/04-development-guide.md`, and `CHANGELOG.md`.

## 2026-09-23 — The debt board says what is closed, and what each open item costs to close

Lux asked for the document to state explicitly what is resolved and to specify the solution for
each open item. Pushed directly to `develop` and `main` at his instruction, bypassing the PR
convention — his call on his repo, and a docs-only change.

- **Added a status board at the top.** Seven entries, ~700 lines, and no index existed: the state
  of the board could only be read by scanning every heading. Each row now carries the status and
  the named fix.
- Defined what the statuses mean, because they were being used loosely: *RESOLVED* is behaviour
  fixed **and** verified with the evidence in the entry, not code merged. *OPEN* means a decision
  is recorded and the work is deliberately undone — so "open" never reads as "undiagnosed".
- **TD-006's heading was stale and contradicted its own body.** It said "one live and unmitigated"
  while the body already recorded the blog write vector closed in three layers on 2026-09-22.
  Corrected to "sharing unchanged, both exposures bounded", with a dated note saying what moved.
  Found by checking the heading against the body rather than trusting either — a heading is what a
  scan reads, so a stale one is worse than a stale paragraph.
- **TD-007 closed on a vague paragraph; it now names four fixes.** The useful part was not listing
  them but stating how they relate:
  - Reactivation is the real work, and `getAllProfiles` filtering `deleted_at is null` is the
    blocker to discover *before* starting, not during.
  - The burned address is **subsumed** by reactivation, not a separate fix — worth saying, because
    it looks like two problems.
  - The retained `auth.users.email` is **held pending a decision**, because scrubbing it conflicts
    with reactivation: release the address and you cannot return the account to the right person.
    Two coherent designs, one unmade choice; nothing should change there until it is made.
  - The avatar file has **no conflict and no decision** attached, so it is the cheapest of the
    four, and it is flagged to ride along with reactivation: a public bucket plus a code path that
    cannot delete means the first deactivation of someone with a photo makes it permanent.
- **Verified:** documentation only, no application code touched, so no tests were run — checked by
  reading the diff and by confirming all seven headings still parse. `main` was an ancestor of
  `develop`, so both branches take the same commit as a fast-forward with no merge commit and no
  divergence.
- Files that matter: docs/TECHNICAL_DEBT.md, CHANGELOG.md.

## 2026-09-23 — Release 0.34.0, "Quién y Cuándo"

Lux asked to cut the release and merge develop into main.

- **Pre-flight first, because main is what the household's production deployment and the public demo
  both track.** The release procedure's step 4 is the dangerous one — code reaching production ahead
  of a migration makes queries fail silently. Checked both projects directly rather than trusting
  the entries that say it was done: `can_modify_own(text)` present, both soft-delete columns, 5
  policies referencing the function, and on production both migration history rows. On the demo
  also: `member_permissions` seeded (5 rows), the credential trigger attached, the reset job
  scheduled. Nothing pending, so the deploy carries no schema risk.
- **0.33.0 → 0.34.0.** Minor, because `[Unreleased]` held several `feat` and no breaking change. Not
  1.0.0 — that is reserved for the household/public split, per AGENTS.md, and nothing here goes near
  it.
- Three places bumped as the convention requires: `package.json`, `APP_VERSION` plus a new entry at
  the top of `lib/changelog.ts`, and `## [Unreleased]` closed as `## [0.34.0] - 2026-09-23` with a
  fresh empty `[Unreleased]` above.
- **The section had two separate `### Changed` blocks**, from insertions across different sittings.
  Merged into one while closing it, per Keep a Changelog. Done mechanically — parse by heading,
  concatenate, re-emit in canonical order — and the bullet count was asserted before and after: 50
  either way (Added 20, Changed 11, Fixed 14, Removed 5). Nothing dropped.
- **The public entry is seven changes out of fifty bullets**, which is the point of the two-file
  split: `lib/changelog.ts` is what a household member reads. Kept the two that actually affected
  their data — dates resolved in the server's zone rather than the household's, and days-to-due off
  by one across a DST transition — plus the timezone setting, the deactivation change and its new
  warning, the service-role removal, and the demo being usable. Left out every TD entry, AGENTS.md
  correction, lint change and doc rewrite.
- Titled "Quién y Cuándo": the release's two real themes are whose records these are after someone
  leaves, and what date something happened on. Matches the register of "Una Sola Cara", "Puertas
  Afuera".
- **Verified:** `pnpm typecheck` clean and echoing `0.34.0` (the free check that the package.json
  bump took), `pnpm lint` clean including the date contract, `pnpm test` 247 passed across 22 files,
  and `pnpm build` succeeded — the release procedure's step 5.
- Files that matter: package.json, lib/changelog.ts, CHANGELOG.md.

## 2026-09-23 — Deactivation now warns about what it cannot undo

Lux asked for a warning rather than a fix, explicitly as a stopgap until reactivation is designed.

- **What was already there:** the dialog ended with "No se puede deshacer." — true, but a trailing
  clause after four lines of explanation, and easy to skim past.
- **What was missing entirely:** any mention that the member's email address is burned. That is the
  consequence an admin cannot discover on their own until a re-invite fails weeks later with a
  message that tells them to try again.
- Added a set-apart warning block inside the dialog: cannot be undone, cannot be reactivated,
  address occupied for good, and what actually happens if the person returns — invited under a
  different address, new member, earlier records still under the anonymous identifier.
- The success toast now repeats the address consequence, since the dialog's version is gone from the
  screen by then.
- **A nesting trap worth recording:** Radix renders `AlertDialogDescription` as a `<p>`, so the
  warning is a `block`-display `<span>` rather than a `<div>`. A div there is invalid HTML and would
  have produced a hydration warning. Noted in a comment at the call site.
- Used `border-expense` / `text-expense` after checking the token is real — `--color-expense` is
  registered in `app/globals.css` and `text-expense` was already in use in this same file. Not
  assumed from the button's `bg-expense`.
- **Deliberately not built:** a check at invite-mint time that would catch a burned address when the
  admin types it, which is the genuinely useful version. It needs an `auth.users` lookup from the
  invite flow and is beyond what was asked; noted here rather than started.
- TD-007 updated to say the consequence is now disclosed, and to say plainly that disclosure is not
  a fix — the behaviour it describes is unchanged.
- **Verified:** `pnpm typecheck` clean, `pnpm lint` clean including the date contract, `pnpm test`
  247 passed across 22 files. Not verified: how the block renders at narrow widths — no browser
  reachable from here, and the app's own responsive rule means that is worth a glance on a phone.
- Files that matter: components/admin/users-management.tsx, docs/TECHNICAL_DEBT.md, CHANGELOG.md.

## 2026-09-23 — The avatars bucket is public, so TD-007's open question is answered

I had left "is the avatars bucket publicly readable" to Lux as a two-second dashboard check. That
was the wrong call — I have read access to both projects and could answer it myself, which is what
the honesty rule about not delegating verification is for. Checked instead of asked.

- **`storage.buckets.public` is `true` on both projects.** So a departed member's avatar needs no
  session and no JWT: a plain GET on the object path serves it. The `storage.objects` RLS policies
  are not what gates reads of a public bucket, which is the part that makes this worse than the
  entry implied.
- **Nothing is exposed today.** Production holds 2 avatar objects and 0 deactivated profiles. The
  exposure begins the first time a member who uploaded an avatar is deactivated, and is permanent
  from then on, since no code path removes the object.
- **The fix, when it is wanted:** a Storage API call inside `deactivateUser`. Not optional-nice —
  it is the *only* route, because `storage.protect_delete()` refuses a direct SQL DELETE on
  `storage.objects` and `pg_cron` cannot reach the Storage API. Same constraint already documented
  for the demo reset.
- **Not fixed here.** Nothing is orphaned yet and the change belongs with the reactivation work
  Lux deferred, not bolted onto a documentation commit.
- **Verified:** queried both projects directly for bucket flags, object counts and deactivated
  profile counts. Documentation-only change; no application code touched, so no tests run.
- Files that matter: docs/TECHNICAL_DEBT.md (TD-007 item 3).

## 2026-09-23 — TD-001 closed, and its own rationale was backwards

Lux ran check 1 on his local stack and reported results; check 2 was discharged here.

- **Check 1 passed**, all three assertions. Deactivated `bruno@ejemplo.com` as the admin: rejected
  at login, records shown as `Miembro 20eb` rather than collapsed into "Usuario Eliminado", and
  patrimonio neto identical at 96 057,13 USD before and after. That last one is the real proof —
  the old hard delete moved `created_by`, so a departed member's records changed hands.
- **Check 2 was discharged without a second trip to his machine.** `handle_new_user` is a database
  trigger and needs no application: `createUser` is an `auth.users` insert carrying the invite's
  role in `user_metadata`, which is exactly what was reproduced on the demo project inside a
  transaction that was rolled back. Rollback was **confirmed honoured first** with a throwaway
  table before anything was written, and the project was confirmed clean afterwards — no synthetic
  users, no synthetic profiles, no leftover `deleted_at`, 3 active real profiles.
- Scenario A (one member deactivated, admin active): new account role `viewer`. Passes.
- **Scenario B (every real profile deactivated): `admin`.** Which confirms the inversion I had
  only inferred from the SQL the day before. TD-001 claimed the added `deleted_at is null` clause
  stops deactivation from making the next signup an admin; it does the opposite, because
  `is_first_user` is `NOT EXISTS(real, active profile)` and excluding deactivated rows shrinks that
  set. Corrected in the entry rather than edited away, with the measurement.
- **What actually prevents the escalation** is `deactivateUser` refusing self-deactivation, so the
  acting admin always survives. The guard is in the server action, not the SQL. Worth knowing
  before anyone "simplifies" that check.
- **Lux's first attempt at check 2 failed for a reason that turned out to be a product fact**, not
  a mis-run: he minted the invite for the address of the member he had just deactivated, and signup
  refused with "already been registered". Correct behaviour — the `auth.users` row is retained
  deliberately — but it means a departed member's address is burned for good. My runbook never said
  the address had to be one that never existed; that omission was mine.
- **New TD-007** for what exercising the flow surfaced, all sharing one root (the retained row keeps
  its email): no reactivation path anywhere, the burned address, and a PII scrub narrower than
  TD-001 claims — `auth.users.email` retained indefinitely, and the avatar *file* never removed
  from storage, only its URL cleared. Left explicitly unverified in the entry: whether the avatars
  bucket is publicly readable, which decides whether that file is reachable without a session.
- **Reactivation designed, then deferred at Lux's call.** Recorded as two designs that are not the
  same product — reactivate (returns as themselves, records theirs again) versus free the address
  (returns as a new profile, old records stay `Miembro xxxx`). Reactivation is the right one;
  freeing the address is deliberately not offered as an admin preference, since that makes "does
  attribution survive" a setting nobody remembers choosing. The blocker if it is ever picked up:
  `getAllProfiles` filters deactivated members out, so the admin page cannot list one.
- **Ruled out:** correcting the `handle_new_user` clause itself. The behaviour is safe as it stands,
  the reachable-state argument holds, and changing promotion logic to fix a comment is a worse
  trade than fixing the comment.
- **A false alarm, recorded so nobody re-investigates it.** The "Incl. usuarios eliminados" toggle
  looked missing; it renders on `role === "admin" && scope === "mine"` and the check was done in
  "all" scope. It also governs the legacy placeholder rows, not soft-deleted members.
- **Also noted, not fixed:** `?error=registro` is a catch-all that renders "Probá de nuevo" for an
  already-registered address, which can never succeed. In TD-007 as minor.
- **Verified:** no application code changed, so no tests were run — this is a documentation change
  and was checked by reading the diff. The database work was the two rolled-back transactions
  above, both confirmed to have left nothing behind.
- **Still open:** the segments/"pro" product direction is Lux's to write up with Codex and was
  deliberately kept out of TD-007. The audit log remains separate and undiscussed, as TD-001 said.
- Files that matter: docs/TECHNICAL_DEBT.md (TD-001 closed, TD-007 added), CHANGELOG.md.

## 2026-09-23 — A visitor could brick the demo by changing Bruno's password

Lux asked what happens if a visitor changes a visitor account's password. The answer was worse than
either of us assumed, so he chose prevention over the alternative (restoring the hash hourly).

- **The hole.** `changePassword` (`lib/actions/profiles.ts:248`) only requires the current password,
  and the demo prints its own credentials on the login page. `/perfil` has no role gate, so Bruno
  *and* Clara could do it. Four clicks and the published credentials stop working for everyone.
- **Nothing would have undone it.** `demo.managed_tables()` is twelve `public` tables plus `profiles`
  updated in place; `auth.users` appears nowhere in `04-baseline-reset.sql`. The README states that
  exclusion as a feature — passwords and Ana's ban survive every reset — and it is, but it is also
  exactly what made a visitor's change permanent. Both halves are now written down together.
- **Bounded to a lockout, not a takeover, which is why this was not a fire.** Grepped for an
  email-change surface: `updateUser({ email })` appears nowhere in the app. `role` lives in
  `profiles`, which the reset *does* restore (line 189), and `updateOwnProfile` writes only
  `full_name` and `avatar_color`.
- **Avatar uploads were already blocked** — checked rather than assumed: `is_demo_account()` exists
  on the live project and all three `avatars_*_own` policies carry `AND NOT is_demo_account()`. Half
  of what Lux asked for was done a day earlier.
- **The control is a `BEFORE UPDATE` trigger on `auth.users`, not the server action.** A visitor with
  a session has a JWT, and GoTrue's `PUT /auth/v1/user` changes a password without this application
  seeing the call. Every path ends at an UPDATE on `auth.users`, so that is where it belongs. The
  server action refuses too, but for the error message; said so in the code so nobody mistakes it for
  the control.
- **Feasibility checked before designing on it**: `postgres` is *not* a member of
  `supabase_auth_admin` (which owns `auth.users`) but does hold `TRIGGER` on it, and
  `on_auth_user_created` is precedent for a postgres-owned trigger function there.
- **The escape hatch is required, not a convenience.** Because `postgres` lacks ownership,
  `ALTER TABLE ... DISABLE TRIGGER` is unavailable — without a way through, those passwords could
  never be reset by anyone again. `SET LOCAL demo.allow_credential_change = 'on'` opens it for one
  transaction. Unreachable from outside: setting a GUC needs a SQL connection, PostgREST exposes only
  `request.*` from the JWT, and GoTrue sets nothing.
- **Scope was the risk, not the logic.** This `auth.users` is shared with the photography blog, so
  Lux's own account is in the table and a trigger that raised on ordinary writes would lock him out
  of both apps. It raises only on `IS DISTINCT FROM` changes to `encrypted_password` or `email`, for
  addresses in the new `demo_account_emails()`.
- **Verified in two stages rather than straight onto `auth.users`.** First six cases against a
  scratch table carrying the same trigger function — password change blocked, email change blocked,
  bookkeeping-only update allowed, same-value password rewrite allowed, non-demo account allowed,
  hatch allowed. Then five against live `auth.users`, using no-op writes (`SET x = x`) and, for the
  hatch, a fresh bcrypt hash of the *same* password so the trigger saw a real change while the
  credential stayed `demo-1234`. All eleven passed; both published credentials still verify against
  `demo-1234` afterwards, and the scratch tables were dropped.
- **Applied to the live demo project** (`fbyklapnjxhbtmwjsdnj`), including the refactored
  `is_demo_account()`, so the database matches the file. Confirmed after: helper returns the three
  addresses, three avatar policies intact, trigger attached.
- **Ruled out:** restoring `encrypted_password` from the baseline hourly. It would have bounded the
  damage to an hour instead of preventing it, and it is the weaker control — prevention costs a
  visitor nothing, since changing a shared demo password was never a sensible thing to offer.
- **Also ruled out:** blocking `phone` and `banned_until` in the same trigger. No surface reaches
  them and a wider trigger on a shared `auth.users` is a worse trade than a narrow one.
- **Verified**: `pnpm typecheck` clean, `pnpm lint` clean (including the date contract), `pnpm test`
  247 passed across 22 files.
- **Still open**: the trigger is applied by hand, like the rest of `supabase/demo/`, so a project
  rebuilt from scratch needs `01-restrict-demo-account.sql` re-applied — the README says so and now
  says why. Nothing verifies from the outside that it is installed.
- Files that matter: supabase/demo/01-restrict-demo-account.sql, supabase/demo/README.md,
  lib/actions/profiles.ts, components/perfil/change-password-card.tsx, lib/demo.ts, CHANGELOG.md.

## 2026-09-22 — The demo login advertised credentials that did not exist

- **Lux merged `develop` into `main` himself (#143) and the deploy is healthy**, but the demo login
  failed with "credenciales incorrectas" against the exact pair printed on its own splash screen.
- **Cause: a code-versus-data gap I created and did not close.** `lib/demo.ts` is what the login page
  reads, so publishing Bruno and Clara there takes effect the instant the code deploys. The passwords
  live in the database, and `scripts/seed-demo.mjs` only governs a **fresh** seed — the demo project
  was seeded under the old script, where `demo@ejemplo.com` got `demo-1234` and the three personas got
  the unguessable household password. I changed both halves in the same PR and shipped only one of
  them, because the other half is data.
- **Fixed on the demo project**, not in code: `encrypted_password = crypt('demo-1234', gen_salt('bf', 10))`
  for Bruno and Clara. GoTrue stores bcrypt (`$2a$10$`, 60 chars) and pgcrypto is installed, so this is
  the format it already uses rather than a substitution.
- **Verified rather than assumed**, with the check GoTrue itself performs — re-hash the candidate using
  the stored hash as the salt: `encrypted_password = crypt('demo-1234', encrypted_password)` returns
  true for Bruno and Clara, **false for Ana**, who also remains banned. Ana staying closed was the
  thing most worth confirming, since a blanket update would have reopened the admin account.
- **`auth.users` is outside the managed baseline**, so the new passwords and Ana's ban survive every
  hourly reset rather than being restored away. Confirmed afterwards: 0 drift across 13 tables.
- **The general lesson, written into `supabase/demo/README.md`:** a change split between code and
  seeded data only half-ships. The new "Migrating a demo that was already seeded" section carries the
  whole in-place path — passwords, the admin ban, the `member_permissions` rows, retiring the old
  viewer — and says to recapture the baseline **last**, since `capture_baseline()` snapshots
  `profiles` and capturing before an account is removed is what leaves `baseline_drift()` dirty.
- **Checked the branch state after his merge rather than assuming:** `origin/develop..origin/main` is
  just the #143 merge commit, so `develop` holds all the content and AGENTS.md's backport rule does not
  apply — nothing reached `main` without coming through `develop`.
- Open, unchanged: TD-001's deactivation flow is still unexercised, and nothing in the demo has been
  clicked through by hand — which is precisely how this got out, so that item is worth more than it
  looked yesterday.
- Files that matter: supabase/demo/README.md, CHANGELOG.md. The fix itself was data on the demo
  project, with no code change needed.

## 2026-09-22 — Route B, the demo becomes usable, and the blog's admin gets a real check

Lux asked to work unattended from here; this entry is the record of what was decided without him.

- **Route B is bigger than I told him, and I said so before writing code.** I had scoped it as
  "loosen `transactions` RLS and drop the escalation". `createAdminClient()` turned out to appear in
  **11 action files**, with two distinct kinds of use: a legitimate `if (!isOwn)` escalation for
  cross-user grants RLS should refuse, and an own-record escalation that only existed because RLS was
  `is_admin()`. Only the second is Route B's business.
- **RLS had to consult `member_permissions`, not just ownership.** Granting own-record writes by
  ownership alone would have given every member in every household direct delete, contradicting the
  documented design ("members request deletions"). So `can_modify_own(resource)` mirrors
  `resolveEditMode(scope='own')`, including its `request` default. The duplication between SQL and
  TypeScript is deliberate: RLS is authoritative, the TypeScript decides which flow to offer, and a
  disagreement surfaces as an error rather than a silent over-permission.
- **Two regressions caught by reading the code rather than trusting the pattern.**
  Projected transactions do **not** consult `member_permissions` — `projected-transactions.ts`
  checks ownership and nothing else — so requiring a grant would have removed a capability every
  household has today. The policies carry `(is_projected = true or can_modify_own('transaction'))`
  to preserve both tiers. And `categories.ts` defaults to **`allow`**, not `request`, and checks no
  ownership at all, so a member can currently delete any non-system category including the 28 the
  migrations create with `created_by = NULL`. A uniform policy would have narrowed that twice over,
  so categories were dropped from the migration entirely and the reasoning recorded in its header.
  Assets were dropped too: their writes go through SECURITY DEFINER RPCs, so a policy there would
  have enabled nothing this change touches.
- **My migration header claimed `member_permissions` is empty in every household. It is not.**
  Production holds 7 rows: two global `own = 'request'`, and one member with `own = 'allow'` across
  five resources. Behaviour is still preserved — that member's writes went through the admin client
  and now pass RLS on the same rows — but the claim was wrong and is corrected against the live
  configuration.
- **Verified functionally, by impersonating JWTs against the demo project.** As Bruno (member,
  `own = allow`): own UPDATE **1 row**, Ana's UPDATE **0 rows**, own DELETE **1 row**. As Clara
  (viewer): UPDATE **0**, DELETE **0** — `can_write()` is false, which is why every policy branch
  includes it even though `can_modify_own()` returns true for her. All without a service-role key,
  which was the entire point. Then one `demo.reset_demo_data()` returned all 13 tables to byte-exact.
- **Applied to both remotes, with the history row written by hand.** `execute_sql` plus an explicit
  `insert into supabase_migrations.schema_migrations (version, name) values ('20260922000002', ...)`,
  so the recorded version matches the filename. `apply_migration` would have generated its own
  timestamp and left production with a remote version no local file explains — which is exactly the
  trap that cost an hour earlier tonight.
- **The demo's endgame is in place.** `demo@ejemplo.com` deleted; Bruno and Clara published on
  `demo-1234`; `member_permissions` seeded (own `allow`, others `request`, categories `block`);
  Ana banned until 2126 (`banned_until`), which unlike an unrecorded password does not depend on a
  secret staying secret and survives every reset since the restore does not touch `auth.users`;
  baseline recaptured afterwards, 0 drift across 13 tables.
- **`01-restrict-demo-account.sql` went from optional to required** and its header said the opposite.
  Bruno is a member, so `can_write()` is true and he could upload avatars — the one thing the reset
  cannot undo, since `storage.protect_delete()` refuses SQL deletes and `pg_cron` cannot reach the
  Storage API. Applied, with `is_demo_account()` now covering Bruno and Clara (and the retired
  address, so applying it to an older seed still closes the hole).
- **The blog's `/admin` now checks the owner, not merely authentication** —
  `luxsolari/luxsolari-is-a-dev` PR #58: `middleware.ts` for all nine routes plus a new
  `app/admin/layout.tsx`, because a middleware matcher is easy to narrow by accident. The allowlist
  defaults to the owner's uid rather than empty, since failing closed on an unset env var would lock
  the only author out of his own admin on deploy; the already-applied RLS is what makes that
  affordable. **Not verified by a build** — that repo has no `node_modules` here, so it was checked
  by inspection (alias resolution, `await createClient()`, the `import type React` convention).
  Worth a local `pnpm build` before merging.
- **Documentation corrected rather than appended to.** AGENTS.md's RLS pattern was wrong in both
  halves and its member role description overstated what a member can do; README.md advertised the
  retired demo account in three places; `supabase/demo/README.md`'s central claim ("the published
  account is a viewer, and that is the whole design") was the design's rationale and is now history,
  so it is rewritten as history rather than left standing; TD-001 still said the remote had not had
  its migration applied; TD-006's fix is now recorded as applied.
- Verified: `pnpm typecheck`, `pnpm lint` and `pnpm test` (247 passing) all pass. **Not verified:**
  nothing was exercised through the running application — no local stack in this container — so the
  member edit/delete UI path and the demo login page are checked at the database and type level only.
  TD-001's deactivation flow also remains unexercised.
- Files that matter: supabase/migrations/20260922000002_own_record_writes_under_rls.sql,
  lib/actions/{transactions,projected-transactions,subscriptions,accounts}.ts, lib/demo.ts,
  app/auth/login/page.tsx, scripts/seed-demo.mjs, supabase/demo/{01,04,README}, AGENTS.md, README.md,
  docs/TECHNICAL_DEBT.md.

## 2026-09-22 — The demo's reset had been dead for two days, and the replacement restores a baseline

- **Lux's design was right and I misread it twice before getting there.** He wants Bruno and Clara to *be*
  the visitor accounts, with seeded data, and an hourly job that reverts everything to the pre-seeded
  state. I first objected that Bruno owns 128 of the 287 seeded transactions — correct as a fact, and
  irrelevant to his design, because I was applying the old reset's delete-by-creator logic to a model
  that restores instead. Recorded because the objection reads sensible and was wrong.
- **What actually blocks publishing Bruno is the service-role key, and the repo already said so.**
  `supabase/demo/README.md` had worked it out: member writes route through `createAdminClient()`
  (`lib/actions/transactions.ts`), so a writable public account needs a key that bypasses RLS entirely —
  and its own parenthetical, "including, if the demo is co-located, someone else's", is now live, since
  the demo shares a project with the blog. Confirmed worse than that: `deleteTransaction` uses the admin
  client **unconditionally**, for admins too. So Route B was agreed — loosen `transactions` RLS to
  own-record UPDATE/DELETE (matching `subscriptions` and `assets`, which already allow it) and drop the
  member escalation, so no key is needed. Not built yet; Lux asked for the reset first.
- **The reset job had failed 28 of its 29 runs.** `cron.job_run_details` shows every run since
  2026-09-21 00:00 erroring on `DELETE FROM storage.objects` — Supabase installs
  `storage.protect_delete()`, which rejects direct deletes on storage tables. One statement took the
  whole hourly reset down, silently, for two days. The demo's stated anti-vandalism mechanism was not
  running. This is the map-vs-territory case worth remembering: everyone including the README believed
  it worked.
- **Built `supabase/demo/04-baseline-reset.sql`.** Snapshot in `demo.baseline` (surrogate key on
  purpose: `user_settings` is `(user_id, key)` and `investment_valuation_snapshots` is a bigint, so the
  managed tables share no key shape), `demo.capture_baseline()`, a restoring `demo.reset_demo_data()`,
  and `demo.baseline_drift()`.
- **Four things made it non-obvious, all found by checking rather than assuming.**
  `session_replication_role = replica` is the usual way to suppress triggers and **Supabase denies it**
  ("permission denied to set parameter"), so it disables triggers per table — which works because the
  tables are `postgres`-owned and the functions are SECURITY DEFINER. `DISABLE TRIGGER USER` leaves FK
  triggers alone, so order is real: **all 51 FKs are NOT DEFERRABLE**, and the RESTRICT edges from
  `dual_investments` to `assets` force dual_investments to be emptied first.
  `dual_investments.rolled_from_id` references its own table under RESTRICT, so it is nulled before the
  delete pass. And `investment_valuation_snapshots.id` is a bigint identity, so its sequence is reset
  after the insert pass — generically, via `pg_get_serial_sequence` over every column.
- **A near-miss worth recording: I almost concluded there were no foreign keys at all.** Two
  `pg_constraint` queries returned empty and I was about to design the restore on "ordering is free".
  The cause was mine — `contype` for a foreign key is lowercase `'f'` and I had filtered on `'F'`.
  `information_schema` reporting 51 FKs against `pg_constraint` reporting 0 is what caught it. Checking
  a surprising result against a second source is what saved the design.
- **Verified by fingerprint, not by eye.** `demo.baseline_drift()` compares a per-table `md5` of
  `to_jsonb(row)` against the snapshot. Zero drift immediately after capture; then a simulated visitor
  session — two added transactions, five edited, twenty deleted, a whole investment account deleted
  (cascading its assets, movements and snapshots), a profile renamed and escalated to admin — took 6
  tables out of 13 to drift, and one reset returned **all 13 to byte-exact**.
- **One real bug caught by that check.** The first restore left `profiles` drifting forever: the
  `profiles_updated_at` trigger calls `handle_updated_at`, which stamped `now()` over the restored
  `updated_at`. Fixed by including `profiles` in the trigger-disable set and restoring every column but
  the primary key. Without the fingerprint I would have called it done — the visible mutations were all
  correctly reverted.
- **Ruled out: deleting avatar objects from the reset.** `storage.protect_delete()` forbids it and
  `pg_cron` cannot call the Storage API, so prevention is the control and the reset only reports.
  **Ruled out: removing a profile the baseline does not know about**, since that means deleting an
  `auth.users` row — `03-clear-seed.sql`'s job, not an unattended hourly one's. Both reported as
  WARNINGs so a gap is visible.
- **Guarded the old file.** `02-reset-job.sql` now raises if `demo.baseline` exists, so re-applying it
  cannot quietly swap a working restore for the broken delete. Verified the guard fires.
- Open: Route B (the RLS and app change), then the `member_permissions` global row
  (`own → allow`, `others_member → request`, `others_admin → block`), then publishing Bruno and Clara,
  removing `Visitante`, and re-capturing the baseline afterwards. Also still open from earlier:
  TD-001's deactivation flow has never been exercised.
- Files that matter: supabase/demo/04-baseline-reset.sql (new), supabase/demo/02-reset-job.sql
  (superseded, guarded), supabase/demo/README.md, CHANGELOG.md.

## 2026-09-22 — TD-001 merged, both remotes applied, and the CLI was linked to the wrong project

- **#141 is merged to `develop` (`9e3401b`).** The gate on it did not close, it moved: the two
  functional checks are now owed **before `develop` merges into `main`**, because neither the
  household's production deployment nor the public demo tracks `develop`. Merging shipped nothing;
  cutting a release without those checks would.
- **`supabase db push` against production applied `20260922000001` and only it.** Verified by
  querying the remote schema rather than trusting the CLI's output: both columns present,
  `profiles_active_idx` present, `profiles_deleted_by_fkey` = `n` (SET NULL),
  `profiles_id_fkey` = `c` (CASCADE, untouched), `handle_new_user` carrying `and deleted_at is
  null`, `profiles_update_own` reading `((auth.uid() = id) AND (deleted_at IS NULL))`, the history
  row recorded, zero deactivated rows.
- **The push failed first, and the CLI's suggested fix would have destroyed data.**
  `db push` reported 15 remote versions absent locally and offered
  `migration repair --status reverted` for each, plus `db pull`. Diagnosed by querying both projects
  directly: those 15 versions are the *photography blog* project's entire migration history
  (`add_photo_display_settings`, `add_gallery_gear`, `add_image_assets`, …), and none of them exist
  in the home-intelligence project. The local CLI was linked to the blog project —
  `supabase/.temp/project-ref`, which is gitignored and so drifts invisibly. Running the repair would
  have deleted the blog's whole history while its schema stayed applied; `db pull` would have
  overwritten this repo's migrations with the blog's schema. **The refusal was the guardrail working.**
  Fixed with `supabase link --project-ref …`. Written up in `docs/10-troubleshooting.md`.
- **Lux was right that the demo needed the migration too, and right about why I had missed it.** The
  blog project's `public` schema holds *both* applications' tables — 19 home-intelligence and 10
  blog, one namespace. Checked for drift before touching it: that project's `handle_new_user` was
  logically identical to production's pre-migration version and its `profiles_update_own` was exactly
  `(auth.uid() = id)`, so the migration's `create or replace` and policy recreate were faithful
  upgrades, not a clobber of something diverged.
- **The demo's copy was applied out of band, deliberately without a history row.** That project's
  `schema_migrations` tracks only the blog repo's 15 migrations; home-intelligence's 98 were never
  recorded there. Recording `20260922000001` would have given the project a remote version with no
  file in the blog repo, breaking *that* repository's `db push` with the mirror-image error. Verified
  afterwards: same seven checks pass, history still 15 rows, our version absent from it, demo data
  untouched (5 profiles, 287 transactions).
- **Two of my own errors, both caught by Lux pushing back.** First, I quoted Pro at **$10/month**; it
  is **$25** entry, with $10 for *additional* projects beyond that — which is what makes "not worth
  it yet" the right call rather than a close one. Second, and worse: I correctly argued that
  `demo_`-prefixed tables inside the production project provide no isolation, because PostgREST
  serves whatever the caller names regardless of what the app requests — and then recommended a
  separate `demo` schema, **which fails identically**, since exposed schemas are project-level and
  the client picks among them via `Accept-Profile`. I recommended the twin of the thing I had just
  ruled out. Recorded in TD-006 so the reasoning survives the session.
- **Ruled out: moving the demo's tables into a `demo` schema.** Not on the table moves — those are
  cheap, since `ALTER TABLE … SET SCHEMA` carries indexes, constraints, triggers and policies along,
  and no policy in that project qualifies `public.`. Ruled out because **all 23 functions hardcode
  `public.`**, `reset_demo_data()` included, and because home-intelligence's migrations are written
  against `public.*` — so every future migration would need hand-translating for the demo, forever.
  A copy of identical SQL today; a translation after a move.
- **Lux's actual goal for the schema split was awareness, and that was met at no cost.** All 29 tables
  in the shared schema now carry an `OWNER:` comment naming the application that owns them, and both
  schema comments state the arrangement, the JWT consequence and the two conditions that would make
  it urgent. Verified: 19 labelled home-intelligence, 10 blog, none missed. Visible in Studio and to
  any `obj_description()` query, which is what folklore-in-a-session is not.
- **Half the risk is accepted; the other half turned out to be live.** One project is one auth realm
  and one PostgREST, and every `SELECT` policy there is `auth.role() = 'authenticated'`, so any session
  can read any exposed table. For the demo's own fabricated data that is fine — it exists to be looked
  at. I wrote TD-006 on that basis, listing "handing out another credential" as a *hypothetical* thing
  that would break the bound.
- **Lux corrected that, and he was right: the condition is already met.** The demo publishes
  `demo@ejemplo.com`'s credentials, and because both apps share `auth.users` that is a valid session
  for the **blog**, whose `/admin` has no authorization check — only an unpublished path. Verified the
  consequence in the policies rather than taking it on trust: `articles_insert_own` is
  `with check (auth.uid() = author_id)` with **nothing constraining `published`**, and
  `articles_select_published` is `using (published = true)` granted to `{public}`. So the published
  credential can create `published = true` articles that render on luxsolari.is-a.dev; `photo_galleries`
  and `photos` share the shape. It is **additive only** — every update/delete policy on the blog's
  tables is own-rows, so existing content cannot be touched — and **unexploited**: zero demo-owned rows
  across all ten blog tables. TD-006 rewritten to describe the actual state instead of a hypothetical.
- **The fix has to be two layers, and the app-layer one is not the load-bearing half.** A login check on
  the blog's `/admin` is correct and is the root-cause fix for who reaches the UI, but it does not bind
  PostgREST: the published credential can `POST` to `/rest/v1/articles` directly, never touching the
  blog app. That is the same lesson as the `demo_`-prefix and `demo`-schema proposals — an
  application-layer control does not constrain the API. So RLS is what actually closes it: a
  `RESTRICTIVE` owner-only policy per blog table, scoped `to authenticated` so `anon` reads and the
  public site are unaffected, and an allowlist rather than a denylist so future signups are covered.
  Not yet applied — awaiting Lux's go, since it is the blog project's authorization model.
- Open: the deactivation flow has **still never been exercised** — the ban call, the PII scrub and the
  partial-failure path. Best run on a local stack; a `develop` preview hits the production database on
  the hobby plan, and there is no reactivate path in the UI. After that, the audit log design.
- Also open and latent, not live: `demo.reset_demo_data()` does not clear `deleted_at`, so a
  deactivated demo member would survive a reset. Unreachable while the visitor is a `viewer` and
  `/admin` redirects non-admins; it goes live if the demo admin's credentials are ever published.
- Files that matter: docs/TECHNICAL_DEBT.md (TD-001 status, new TD-006), docs/10-troubleshooting.md
  (the wrong-link trap), AGENTS.md (`seed:demo` was documented as local-only; it has a
  `--demo --remote` path with its own guards).

## 2026-09-22 — TD-001's migration applied and schema-verified on Lux's machine

- **Lux's correction, carried forward: that was the LOCAL stack. The remote database has not had the migration applied.** Recorded in TD-001 and in this session's standing context. Everything the previous entry verified is true of his laptop and of nothing else.
- **The ordering is forced, and it is the opposite of the usual instinct.** `supabase db push` has to run against the remote project **before** #141 merges, not after: the new code filters on `profiles.deleted_at` in `getAllProfiles` and `getProfileById`, and against a schema without that column those queries fail — breaking user management and making permission checks fail closed.
- **Applying it first is safe, and the reason is worth writing down per change** rather than asserting "it's additive": the two new columns are nullable and nothing existing selects them by name; the index is purely additive; `handle_new_user`'s new `and deleted_at is null` is behaviourally identical while every row is NULL; and `profiles_update_own`'s new `AND deleted_at IS NULL` is always true today for the same reason. So the currently-deployed code cannot notice the migration.
- **A present-tense consequence worth naming:** the journal already records that on the Supabase hobby plan *preview deployments use the production project*. So the #141 preview is right now querying a schema without the column. The green Vercel check does not contradict that — those routes are dynamic (`ƒ`), so the build never runs the queries. A green build on a PR with pending migrations proves the app compiles, nothing more.
- **Found a contradiction inside `docs/11-release-notes.md` while checking the procedure.** Its §4 is correct: a migration the new code references "debe aplicarse antes o al mismo tiempo que el deploy". But the release checklist said `supabase db push` could run "antes o **inmediatamente después** del deploy", which contradicts §4 and would have been wrong for exactly this migration. The checklist now agrees with the section, distinguishes backward-compatible migrations from ones needing a coordinated window, and records the hobby-plan preview caveat.

- Changed: `docs/TECHNICAL_DEBT.md` TD-001 moves from **IMPLEMENTED, MIGRATION NOT YET APPLIED** to **MIGRATION APPLIED, FLOW NOT YET EXERCISED**, with the verification evidence recorded and the remaining checks narrowed from three to two. Docs only; no code change.
- **The migration applies cleanly.** Lux ran it locally (Supabase CLI 2.98.2, Colima on macOS): `Applying migration 20260922000001_soft_delete_profiles.sql...` then `Local database is up to date`, no errors. Worth noting his local stack was three migrations behind before this — `create_invites`, `gate_avatar_uploads` and `mark_existing_households_setup` applied in the same run.
- **The schema was queried rather than eyeballed.** Six checks, all passing: both columns present and nullable with the right types; `profiles_active_idx` carrying its partial `WHERE (deleted_at IS NULL)`; `handle_new_user` containing the new `deleted_at is null` clause; and `profiles_update_own` reading `((auth.uid() = id) AND (deleted_at IS NULL))`.
- **The FK check is the one that mattered and it came back exactly right.** Two rows: `profiles_id_fkey` with `confdeltype = c`, still CASCADE and untouched, confirming the claim that this migration does no FK surgery; and `profiles_deleted_by_fkey` with `confdeltype = n`, SET NULL as intended for the new nullable column. Those two rows together are the concrete demonstration of why TD-001's original plan was impossible: the same `ON DELETE SET NULL` clause is fine on `deleted_by` because it is nullable and fails on `id` because it is the primary key. Recorded in the entry, since it is better evidence than the argument I made from reading the DDL.
- **Two environment notes worth keeping.** `supabase migration up` connects to an already-running database and does not start one, so a stopped stack surfaces as `dial tcp 127.0.0.1:54322: connect: connection refused` — and the CLI's accompanying hint about "Network Restrictions and Network Bans" is aimed at remote projects and is a red herring for a local stack. Separately, `psql` is not installed on his machine; `docker exec -i supabase_db_home-intelligence psql -U postgres -d postgres` runs it inside the Postgres container and needs nothing installed. `docs/01-getting-started.md` already covers `supabase start` and the Colima `DOCKER_HOST` export, which is what unblocked it.
- **Still not verified, and the entry says so:** no member has actually been deactivated. The ban call goes through GoTrue, and the PII scrub and the partial-failure path live in `deactivateUser` — none of which the schema query touches. Two checks remain: deactivate a member and confirm access is gone while their records stay attributed under the anonymised label with "all"-scope totals unmoved; and confirm a fresh signup is not promoted to admin with a deactivated profile present.
- Open: those two functional checks, then the audit log design if Lux wants it.
- Files that matter: docs/TECHNICAL_DEBT.md.

## 2026-09-22 — TD-001 implemented, and the entry's own plan was wrong twice

- Changed: hard-deleting a member became deactivating one. `deactivateUser` bans the auth user, marks `profiles.deleted_at`/`deleted_by`, scrubs the name to `Miembro <first 4 hex of id>`, and reassigns nothing — so `created_by` keeps pointing at the real person. PR #140 (TD-005) merged as `39da8c0` first; fresh branch off `develop`. Lux's context changed the stakes: he is heading for a public release and an admin audit panel is planned, so attribution surviving a departure is load-bearing rather than theoretical.
- **⚠️ The migration has never been applied and the flow has never been run.** No Docker daemon and no Supabase CLI in this container, so nothing below the TypeScript layer could execute. Everything else in this session was verified; this is not. `docs/TECHNICAL_DEBT.md` TD-001 is marked **IMPLEMENTED, MIGRATION NOT YET APPLIED** with the three checks needed to close it, and the entry is deliberately not marked RESOLVED.
- **TD-001's proposed SQL was impossible.** It said to change `profiles_id_fkey` to `ON DELETE SET NULL`. But `profiles.id` is `uuid primary key references auth.users(id) on delete cascade` — the same column is the PK, so it is NOT NULL and the cascade would fail the moment it fired. Deferring changes nothing. Had I followed the entry I would have written a migration that passes review and breaks on the first deletion.
- **And its step 5 would have broken built-in categories.** "Remove the `is_system` column" — `is_system` exists on **two unrelated tables**: `public.profiles` (the placeholder guard) and `public.categories` (built-in categories). Every application-code reference is to *categories*; `profiles.is_system` is only touched inside SQL. Verified by grepping both.
- **Chose the mechanism that needs no unverifiable promise, precisely because nothing could be tested.** `auth.admin.deleteUser(id, shouldSoftDelete)` exists in auth-js 2.98.0 and looked like the obvious answer. Its own documentation says soft deletion "allows user identification from the hashed user ID" — which does not promise the row or its id survive intact, and that is the single thing the design depends on. Banning instead (`updateUserById(id, { ban_duration: "876000h" })`) leaves `auth.users` completely untouched, so the cascade never fires. That is reasoning I can defend without a stack; `shouldSoftDelete` would have been a guess.
- **The read split is the part the entry got most wrong.** Step 4 said to add `WHERE deleted_at IS NULL` to every query reading `profiles`. That would break the attribution the change exists to preserve. Classified all ten reads: membership and permission reads filter (`getAllProfiles`, `getProfileById`, `getCurrentProfile`); attribution and display reads must not (creator-name search in `transactions.ts`, and the requester/resolver name lookups in `solicitudes.ts`, `pending-deletions.ts`, `pending-edits.ts`).
- **The UI copy was already lying before this change.** The dialog said deletion "eliminará permanentemente … y todos sus datos" and the toast said "el usuario y todos sus datos fueron eliminados". Neither was true — the data was reassigned, not deleted. Rewritten in Spanish to describe what actually happens: access lost, name erased, records kept in the historial under an anonymous identifier so totals and auditing stay correct.
- **Partial-failure path is explicit.** If the ban succeeds but the profile update fails, the action returns failure rather than success. Access is revoked either way, but the row still holds the member's name — which is exactly what matters for an erasure request.
- **Ruled out** backfilling previously-orphaned rows. `created_by` was overwritten in place and there is no log to recover the original author, so they are permanently unattributable. The placeholder and `profiles.is_system` therefore stay, and the admin "mine" scope filters still include the placeholder so those rows remain visible. Corrected the now-stale comment in `lib/constants.ts` that described the reassignment logic.
- **Said plainly in TD-001: this does not give an audit panel.** It is the foundation. There is no record of actions over time — `created_by`/`updated_by` carry current attribution only, and `pending_edits` holds a real before/after JSONB trail but only for member-initiated requests needing approval, only for transactions and subscriptions. Admin actions, edits by members with direct `member_permissions`, and anything touching accounts, assets, movements, categories or settings leave no trace. An audit log table is separate and undiscussed.
- **Verified, at the level that was possible:** `pnpm typecheck` 0, `pnpm lint` green, `pnpm test` 247/247, `pnpm build` succeeds with `/admin/usuarios` compiling. The `Profile` type gained `deleted_at`/`deleted_by`, which the typechecker used to find the one stale test fixture. **Not verified:** the migration, the ban call, the RLS policy change, the trigger change, and the whole deactivation flow.
- Open: applying and testing the migration; then the audit log design if Lux wants it.
- Files that matter: supabase/migrations/20260922000001_soft_delete_profiles.sql, lib/actions/profiles.ts, components/admin/users-management.tsx, lib/constants.ts, lib/actions/settings.test.ts, docs/TECHNICAL_DEBT.md.

## 2026-09-21 — TD-005: the household timezone is changeable again

- Changed: a timezone `<Select>` over `COMMON_TIMEZONES` in Admin → Sistema → General, beside the household name, writing through `upsertGlobalSetting(TIMEZONE_KEY, …)` — which validates the value as a real IANA zone as of TD-004. PR #139 merged as `943598f` first; fresh branch off `develop`. This is the first genuinely user-facing change in the TD-002→005 chain; the other four were internal.
- **The page passes the GLOBAL value, not `settings.user_timezone`.** The component already receives a merged `settings` map from `getSettingsMap()`, which would have been the lazy source. But that map layers a per-user override over the global, and this control edits the household setting date-only values are recorded against — so an admin with an override would have been editing a number they could not see. The page reads `getGlobalSetting(TIMEZONE_KEY)` explicitly, matching how `householdName` is already handled on the same page.
- **`router.refresh()` after a successful save, for a reason the existing code already documents.** `app/(dashboard)/layout.tsx` reads the timezone server-side and feeds `TimezoneProvider`, so without a refresh the UI keeps formatting in the old zone until the next navigation. The household-name control has a comment saying exactly this about the sidebar; the same applies here and more visibly.
- **Handled an edge case my own change would otherwise have shown badly.** TD-004 validates against `Intl`, not against `COMMON_TIMEZONES`, so the API accepts any real zone — and a stored zone outside the curated 13 would have rendered the `<Select>` blank, leaving an admin unable to see what was configured. The control now appends the stored value as an explicit "configurada fuera de la lista" option in that case. Found by asking what happens when the stored value is valid but unlisted, not by hitting it.
- **Settled the open question from the entry: existing rows are not re-dated.** Changing the zone leaves every stored date-only value as recorded, and the confirmation toast says so in Spanish. Same reasoning as TD-002's decision on its future-dated rows — a date that cannot be verified against its source is not worth rewriting, and the history records what the application believed at the time.
- **Noted in the date contract rather than changed: display and recording read the setting differently.** The layout feeds `TimezoneProvider` from the override-merged `getSetting`, while writes use `getHouseholdTimezone()`'s global-only read. That looked like an inconsistency worth fixing until I thought about it: each member seeing timestamps in their own zone while a household-global price carries one household date is coherent, and it predates this work. Documented in the Timezone Architecture section instead of quietly altering display behaviour.
- **Verified:** `pnpm typecheck` 0, `pnpm lint` green, `pnpm test` 247/247 (unchanged — this is UI, and vitest is scoped to `lib/**/*.test.ts`, so there are no component tests in this project to add to), `pnpm build` succeeds with `/admin/sistema` compiling. The server side of this path was already covered by TD-004's tests on `upsertGlobalSetting`.
- **Not verified:** the control has not been exercised in a running app. There is no local Supabase stack in this container, so the save path, the toast and the `router.refresh()` behaviour are reasoned from the existing household-name control rather than observed. That is the honest limit of what this session can claim.
- **Ruled out** an explicit save button. The other `<Select>` in the same tab (refresh interval) saves on change, and a discrete choice does not need a second confirmation step the way a free-text field does. The toast plus the optimistic-then-reverted local state covers the failure case.
- Open: TD-001, which is the only entry on the board that predates today. Nothing blocking.
- Files that matter: components/admin/settings-sistema.tsx, app/(dashboard)/admin/sistema/page.tsx, docs/TECHNICAL_DEBT.md, docs/14-date-handling-contract.md.

## 2026-09-21 — TD-004, and the premise I got wrong writing it

- Changed: `isValidTimeZone()` added to `lib/date-utils.ts` and applied at three boundaries — the first-run Zod schema, all four generic `upsert*` actions in `lib/actions/settings.ts`, and `getHouseholdTimezone()`'s read. PR #138 (TD-003) merged as `0f562c5` first; fresh branch off `develop`.
- **TD-004's own premise was wrong, and checking it changed the fix.** I wrote that it "wants to be done alongside whatever UI change offers a proper zone picker rather than a free-text field." The picker already exists: `components/setup/setup-wizard.tsx` renders a `<Select>` over the 13 curated zones in `lib/timezones.ts`. So the scenario I had in mind — an admin fat-fingering a zone name — was never the exposure.
- **The real gap was worse than the one I recorded.** The four `upsert*` actions take an arbitrary `(key, value)`, and Server Actions are network-callable endpoints. Validating only the first-run schema would have left `upsertSetting("user_timezone", "hello world")` open to any authenticated caller. That is the boundary that actually needed closing, and I would have missed it if I had implemented my own entry as written.
- **Validated against `Intl`, not against `COMMON_TIMEZONES`.** The schema's job is "can the application use this zone", not "is it on the UI's shortlist" — otherwise widening the picker would need a schema change too. The one place the curated list *is* the right reference is a test asserting every entry in it is usable, which closes the loop the other way: a typo in the picker can no longer offer a household a zone that throws.
- **Kept the read guard rather than replacing it with the write validation.** Rows stored before the validation existed are not covered by an input-side check, and that function is the funnel every date-only value passes through. Belt and braces is right when the failure mode is an error page for the whole app.
- **Verified as a mechanism, not observed green.** Removing the guard from `upsertMultipleGlobalSettings` makes the new test fail by name; restoring it makes all 247 pass. `pnpm lint` green, `pnpm typecheck` 0, `pnpm test` **247/247** (was 243, +4).
- **Found while grepping the write paths: there is no way to change the timezone after first run.** `setup-wizard.tsx` is the only component that touches it — no control in Configuración, none in the admin area. `docs/14-date-handling-contract.md` claimed "Set via Configuración → General", which was simply untrue; corrected. After TD-002 and TD-003 that setting decides the date on every rate, price and valuation snapshot, so picking wrong at first run matters more than it used to. **Ruled out** building the control here: it is a feature, it was not asked for, and nothing is broken for a household that picked correctly. Recorded as TD-005 with the preferred shape (admin settings, `<Select>` over `COMMON_TIMEZONES`, writing through the now-validating `upsertGlobalSetting`) and the open question of whether a change should re-date existing rows — probably not, for the same reason TD-002 left its future-dated rows alone.
- Open: TD-005. Nothing blocking.
- Files that matter: lib/date-utils.ts, lib/date-utils.test.ts, lib/actions/settings.ts, lib/actions/settings.test.ts, lib/actions/setup.ts, docs/14-date-handling-contract.md, docs/TECHNICAL_DEBT.md.

## 2026-09-21 — TD-003: year, month and "today" now come from the household too

- Changed: the six server-side locations that read year/month off a bare `Date` now resolve through a new `getDatePartsInTZ(date, timezone)` and `getHouseholdTimezone()` — `proyecciones`, `suscripciones` and `balances` pages, the `top-transactions` route, `notifications.ts`, and `subscription-utils.ts`. PR #137 (TD-002) merged as `3e46841` first, so this is a fresh branch off `develop`.
- **`getDatePartsInTZ` returns month 1-indexed and is non-nullable.** 1-indexed to match `parseDateOnly` and SQL rather than `Date#getMonth()` — pinned by a test so nobody "fixes" it into agreement with `getMonth()`, since every call site converts explicitly. Non-nullable because the only way it could fail is an unparseable date-only string from a valid zone, which cannot happen; it throws instead. A silent fallback to a wrong date is precisely the bug class these two TDs are about.
- **Required vs optional timezone, and the asymmetry is deliberate.** `buildSubscriptionProjection()` takes it as required: there is exactly one production caller, so making every caller say which zone it means costs nothing, and an optional zone that silently moves which month a twelve-month projection starts in is the same footgun as the original bug. `daysUntilDateOnly()` takes it as optional: its callers are dominated by client components, where the browser's zone genuinely *is* the viewer's own, so a default is correct rather than lazy. The three server-side callers in `notifications.ts` pass it.
- **Found and fixed a latent bug that was not in TD-003.** `daysUntilDateOnly` subtracted two *local* midnights and took the ceiling. Local midnight to local midnight is 23 or 25 hours across a DST transition, so the quotient was not a whole number. Measured under `TZ=America/New_York` with today as 31 Oct 2026, the day US DST ends: `daysUntil("2026-11-02")` returned **3** instead of 2. Now anchored at two `Date.UTC` midnights, which is always an exact multiple of a day. Buenos Aires never hit it — no DST since 2009 — but the function runs in client components, so a viewer in a DST zone would have.
- **Found a third thing, and hardened the one place that made it dangerous.** `completeSetup`'s Zod schema validates the timezone as `z.string().trim().min(1).max(64)`, so `"hello world"` is storable, and `Intl.DateTimeFormat` throws `RangeError` on a bad zone (verified for `"Not/AZone"`, `"hello world"` and `""`). Since TD-002 and TD-003, nearly every date-only value in the app resolves through that setting, so my own work is what made a bad value app-wide rather than local. `getHouseholdTimezone()` now probes the stored value and falls back to `DEFAULT_TIMEZONE` with a logged error. **Ruled out** fixing the input side here: that is a change to the first-run flow, reachable once per household by an admin typing a zone by hand, and it wants to land with whatever UI gives a proper picker. Recorded as TD-004 with the mitigation and the remaining gap spelled out, including that `setup.ts:132` still passes the unvalidated value to `getDateOnlyInTZ` before storing it.
- **Rule 9 is a review rule and the doc says so.** Unlike rule 8 there is no lint pattern: a bare `.getFullYear()` for a year number is legitimate in about twenty places, so anything that flags it drowns `pnpm lint:dates` in false positives. Claiming a mechanical guard here would be the "guardrail that overstates its coverage" problem this session already ran into twice.
- **A stale count fixed on the way past.** `AGENTS.md` said `lib/date-utils.ts` has "19 exported functions"; it has **21**, and it had 21 before this change too — my edits netted zero (added `getDatePartsInTZ`, deleted `startOfTodayLocal`). Replaced with the `grep -c` that answers it, rather than writing 21 and queueing the next drift. The migrations section of the same file already warns against exactly this.
- **Verified:** `pnpm lint` green, `pnpm typecheck` 0, `pnpm test` **243/243** (was 237, +6), `pnpm build` succeeds. The DST regression was demonstrated against the old implementation before the fix — old 3, new 2 — rather than asserted. The month and year boundary instants were confirmed against `Intl` first: `2026-10-01T01:30:00Z` is 30 September in Buenos Aires and 1 October in UTC; `2027-01-01T01:30:00Z` is still 2026 in Buenos Aires.
- **Ruled out** extending `pnpm lint:dates` to cover rule 9, per the false-positive count above. **Ruled out** changing `buildSubscriptionProjection` to take `(year, month)` instead of `(now, timezone)`: it would be marginally purer but churns the signature further for no correctness gain, since the zone has to reach it either way.
- Open: TD-004. Nothing blocking.
- Files that matter: lib/date-utils.ts, lib/date-utils.test.ts, lib/subscription-utils.ts, lib/subscription-utils.test.ts, lib/actions/settings.ts, lib/actions/notifications.ts, app/(dashboard)/{proyecciones,suscripciones,balances}/page.tsx, app/api/dashboard/top-transactions/route.ts, docs/14-date-handling-contract.md, docs/TECHNICAL_DEBT.md, AGENTS.md.

## 2026-09-21 — TD-002 fixed: date-only values follow the household, not the server

- Changed: `toLocalDateString()` is deleted and all 8 call sites across 5 modules now resolve date-only values with `getDateOnlyInTZ(date, timezone)` and a new `getHouseholdTimezone()` in `lib/actions/settings.ts`. Lux approved all four recommendations from the plan, so: read windows fixed too, existing rows left alone, year/month-granularity reads split into TD-003, one shared helper rather than a fifth ad-hoc read.
- **`getHouseholdTimezone()` reads the GLOBAL setting, not the merged user-override view.** `getSetting()` layers `user_settings` over `settings`, which is right for display preferences and wrong here: rates, crypto and market prices are household-global rows, so two members in different timezones must not stamp one price with two different dates. It falls back to `DEFAULT_TIMEZONE` when the setting is absent or unreadable, which covers the unauthenticated sync path where the admin client is in use.
- **The read windows needed more than a formatter swap.** `since` was `new Date()` then `setDate(getDate() - days)` — runtime-local arithmetic *before* the formatter ever saw it. Rebuilt in date-only space as `addDaysToDateOnly(getDateOnlyInTZ(now, tz), -days)`, which lands on a real calendar day. On the 21st at 22:30 ART the old code asked for 90 days back from Sept 22 (UTC); the new code asks from Sept 21.
- **The duplicate in `date-utils.ts` was kept, on evidence.** `toDateOnlyStringFromDate()` is byte-identical to the deleted helper but has one legitimate caller: it is the inverse of `parseDateOnlyToLocalDate` inside `addDaysToDateOnly`, and that round trip never crosses a zone because both ends read the same runtime-local frame. Verified by probing `addDaysToDateOnly` across UTC, Buenos Aires, New York, and the half-hour-offset zones Lord Howe and Chatham, on DST-transition dates — identical correct output in all five. It now carries a warning and a `date-contract-allow:` marker.
- **The linter is the real regression guard, and the tests are not.** The new tests exercise `getDateOnlyInTZ`, which was always correct — they prove the replacement behaves, they would not have caught the original bug. What catches the *pattern* is rule 8 in `pnpm lint:dates`. Verified as a mechanism, not assumed: reintroduced the inline `getFullYear()` composition in `exchange-rates.ts` and a `toDateOnlyStringFromDate(new Date())`, watched the linter reject both by file and line, then restored and confirmed green.
- **Getting the linter precise took two corrections.** A naive `getFullYear()` pattern flags ~20 legitimate lines. Anchoring on `` getFullYear()}-${ `` matches the date-string composition and correctly skips `header.tsx:47`'s `Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())`, which is the standard ISO-week idiom. And `"use client"` files are exempt because there the browser's zone *is* the viewer's — the three component hits found in the sweep (`transactions-filters.tsx`, `year-selector.tsx`, `header.tsx`) are all client components and all correct. The allow marker also has to sit on the flagged line or the one directly above; my first attempt put it four lines up inside a comment block and the check rightly ignored it.
- **I got a test expectation wrong and the code was right.** My first DST case asserted `2026-03-08T04:30:00Z` resolves to the 8th in New York. It resolves to the 7th: the US transition is at 07:00Z, so 04:30Z is still EST (−05:00) and reads 23:30 on the 7th. I had applied EDT before the jump. Rather than reason again I derived every expectation from `Intl` directly, which also produced a better test — the pair either side of the transition, where the zone's own midnight moves from 05:00Z to 04:00Z. A fixed-offset implementation fails exactly that pair.
- **Corrections to TD-002's original text, now folded in.** Buenos Aires has had no DST since 2009 (verified against Node's tzdata — fixed UTC−03:00 in January and July), so the "regression tests around DST" framing was overcautious for the household's own zone; DST matters only because `user_timezone` is configurable, which is why the test uses New York. The original entry also missed the duplicate helper and the `since` computation. And exposure was narrower than implied: there is no cron, so a bad row required someone opening the dashboard between 21:00 and midnight.
- **Verified:** `pnpm lint` green (eslint + date contract), `pnpm typecheck` 0, `pnpm test` 237/237 (was 233, +4), `pnpm build` succeeds with all routes compiling. Checked for a circular import through the new `settings` dependency, since a cycle yields `undefined` at runtime rather than failing the build: `settings` → `{profiles, date-utils, constants}`, none of which lead back, and `date-utils` and `constants` import nothing.
- **Ruled out** correcting existing future-dated rows, per Lux's call on the plan: migration `20230101000018_cleanup_future_dated_rates.sql` blind-`DELETE`d them once and lost real rate data, and shifting a date that cannot be checked against its source is guessing. New rows are correct from here; the old ones stand as known-noisy history.
- **Ruled out** threading the timezone through the sync call signatures to save queries. A full sync now does about four extra single-row indexed `settings` lookups, against three external HTTP fetches in the same path. Not worth changing four public signatures for.
- Open: TD-003. Nothing blocking.
- Files that matter: lib/actions/settings.ts, lib/actions/{exchange-rates,crypto-prices,market-prices,investments}.ts, app/api/export/route.ts, lib/utils.ts, lib/date-utils.ts, lib/date-utils.test.ts, scripts/validate-date-contract.mjs, docs/14-date-handling-contract.md, docs/TECHNICAL_DEBT.md, AGENTS.md.

## 2026-09-21 — A stray doc deleted, and the live bug it was hiding

- Changed: `lib/12-auto-sync-fixes.md` is gone — 103 lines of implementation write-up from 0.15.4 (PR #90), sitting in `lib/` against this repository's own rule that documentation lives in `docs/`. **Reference check before deleting, as Lux asked:** the only mention anywhere was my own journal entry from an hour earlier; nothing in the codebase imports `.md`; `.md` appears in no build config (`tsconfig.json`, `vitest.config.ts`, `eslint.config.mjs`). Safe, and recoverable from git history like the other pruned documents.
- **Reading it before deleting it turned up a live bug, now recorded as TD-002.** The document prescribes `toLocalDateString()` as the fix for a timezone off-by-one. That helper is still in `lib/utils.ts` and still load-bearing at **8 call sites across 5 modules** — `exchange-rates.ts`, `crypto-prices.ts`, `market-prices.ts`, `investments.ts` and `app/api/export/route.ts`. It composes a date from `getFullYear()`/`getMonth()`/`getDate()`, which read the **runtime's** timezone, not the configured `user_timezone`.
- **Demonstrated rather than argued.** One instant, `2026-09-22T01:30:00Z` — 22:30 on the 21st in Buenos Aires. Under `TZ=America/Argentina/Buenos_Aires` the helper returns `2026-09-21`, correct. Under `TZ=UTC`, which is how Node runs on Vercel, it returns `2026-09-22` — tomorrow. Verified there is no `vercel.json` and no `TZ` variable anywhere in the repository, so UTC is what production gets. The fix worked where it was tested and not where it runs.
- **The corroborating evidence is already in the repository.** `supabase/migrations/20230101000018_cleanup_future_dated_rates.sql` deletes `WHERE recorded_at > CURRENT_DATE` and its own comment calls it "timezone bug cleanup". A migration exists to clean up the rows this helper produces, which is stronger evidence than any reasoning of mine that it produces them here. Every affected column is `DATE NOT NULL`, so there is no timezone left in the value to recover the truth from afterwards.
- **Why the guardrails missed it.** `scripts/validate-date-contract.mjs` looks for bare `new Date()` on date-only fields and never inspects `getFullYear()`/`getMonth()`/`getDate()` composition. `docs/14-date-handling-contract.md` does not mention the helper at all. So the one pattern that is wrong in production sits outside both the linter and the contract.
- **Ruled out fixing it in this pass.** It changes what gets written to four financial tables and shifts two `.gte("recorded_at", …)` read windows in `investments.ts`. AGENTS.md's own scope rule says a change of that size pauses for a plan, and it wants focused regression tests around the 21:00–midnight boundary and DST, plus a decision on whether existing future-dated rows get corrected. Recorded as TD-002 with the demonstration, the call sites and the triggers, so it survives this session whatever Lux decides.
- **Verified:** `pnpm lint` green, `pnpm typecheck` 0, `pnpm test` 233/233. The deletion touches no code path — confirmed by reference check rather than assumed.
- Open: TD-002 is a live production bug awaiting a decision, not a closed item. It is the one thing in this session's work that affects what a household member sees.
- Files that matter: docs/TECHNICAL_DEBT.md, CHANGELOG.md; deleted lib/12-auto-sync-fixes.md.

## 2026-09-21 — The architecture map cut to orientation

- Changed: `AGENTS.md`'s `## Project Structure` block goes from a 61-line transcription of the tree to 11 lines naming the eight top-level directories, `proxy.ts`, and what each is for. `AGENTS.md` is 443 lines, down 70 and up 19 in this commit. Lux asked for top-level orientation only, after the guard on it was pruned in the previous commit.
- **The long map had already drifted, which retires the last argument for it.** It omitted `app/about/` — a real route, the in-app changelog — and the entire `public/` directory, where the icons and the backdrop images live. Two omissions in a block whose stated value was that it had been "tested against the real tree", and the pruned filename check could not have caught either, because both are directories. That is the third distinct way this map has been wrong while claiming otherwise.
- **What was actually lost is filenames, and that was the right thing to lose.** Audited each name the old block carried against the rest of the file: the three Supabase clients, `date-utils.ts`, `types.ts`, `validate-date-contract.mjs`, `timezone-context.tsx`, `auto-sync-on-load.tsx`, `privacy-toggle.tsx`, `settings.ts` and `data-scope.ts` are all still named in their own sections. `projections.ts`, `server-error-utils.ts`, `config.toml` and `use-toast.ts` lost their filename but kept their guidance — `logServerError()`/`logClientError()` and `toast()` are still prescribed in Conventions, which is what an agent needs; the file is one grep away.
- **One thing genuinely lost its last mention and was restored properly.** `cn()` from `lib/utils.ts` appeared nowhere else — the two surviving `utils.ts` hits are both `date-utils.ts`. It went back as a bullet in `### Styling`, next to the Tailwind and cva guidance, rather than as a line in a map. Guidance belongs in the conventions; only orientation belongs in the block.
- **Also trimmed the prose above the block.** The previous commit left a paragraph reciting the pruned check's coverage numbers. Forensics belong in this log and the changelog, not in the file every agent loads on every task, so it is now two sentences: the block is orientation, glob the tree when a path matters, the reasoning is in `CHANGELOG.md` and here.
- **Verified:** every one of the 16 paths the new block names checked against disk, all present. `pnpm lint` green, `pnpm typecheck` 0, `pnpm test` 233/233. My first verification script was wrong — it matched relative path fragments without their parents and flagged `shadcn/` from "shadcn/ui" as a directory — so the check was redone explicitly. Worth recording: with the lint check gone, verifying this block is a manual step, and a sloppy manual step is how the drift got in.
- **Noticed, not touched:** `lib/12-auto-sync-fixes.md` is a stray document sitting in `lib/`, against this file's own rule that all docs live in `docs/`. Its `12-` prefix matches the `docs/NN-` convention, so it looks like an orphan from the docs tree. Raised with Lux rather than pruned unasked.
- Open: the stray `lib/` document. Rides PR #136.
- Files that matter: AGENTS.md, CHANGELOG.md.

## 2026-09-21 — The map check audited, and pruned

- Changed: `scripts/validate-agent-map.mjs` is gone, with the `pnpm lint:agents` step. `pnpm lint` is `eslint . && pnpm lint:dates` again. `AGENTS.md` now states that the Project Structure map has no guard on purpose, and that a reader who needs a specific path should glob the tree rather than trust the map.
- **I argued for keeping this an hour ago and the argument does not survive measurement.** Lux pushed on whether it was actually used. The numbers: it validated **13 filenames** out of a **61-line** map, and **55 of those lines name directories it never checked**. Eight of the 13 are framework conventions — `layout.tsx`, `page.tsx`, `types.ts`, `utils.ts`, `server.ts`, `client.ts`, `admin.ts`, `config.toml` — which cannot disappear while the framework is in use. Real coverage was five mutable filenames.
- **The decisive fact is that this repository has no CI.** No `.github/`, no workflow files, no git hooks, no husky — all four verified absent. So `pnpm lint` fires only when a human or an agent types it. My whole case for keeping the script was "a mechanism, not a promise", which is the phrase the original script's own header used to justify itself. Without CI it was never a mechanism. An agent careless enough to leave a stale map is the same agent who does not run lint.
- **It never caught anything.** Every mention across `JOURNAL.md` and `CHANGELOG.md` is either me describing the check or the `csv-parser.ts` incident that *predates* the file-level check. Zero recorded catches in the two releases it existed for.
- **And it was the third instance of a pattern this log already names.** The 0.33.0 entry below records: "Earlier the same day I checked the architecture map against *directories* and missed a stale *file*. Both times the check was narrower than the claim I made from it." This check was narrower again, and worse, it *printed* the broad claim — "project map matches the tree" — on every lint run. A guardrail that overstates its coverage is not neutral; it manufactures the confidence that lets the real drift through.
- **Kept, and why they are not the same case.** `validate-date-contract.mjs` stays: it guards an actual correctness contract on financial dates where a violation is a silent off-by-one on someone's money, and it inspects real source rather than prose about source. `gen-local-jwt.mjs` stays: unwired to `package.json` by design, it is the documented recovery path in `AGENTS.md` and `docs/10-troubleshooting.md` for a JWT failure that would block local signup entirely, and it costs nothing to keep. `capture-screenshots.mjs`, `generate-icons.mjs` and `seed-demo.mjs` are all wired to commands and were used as recently as 0.33.0.
- **Ruled out** also trimming the 61-line Project Structure block, which is the deeper version of this problem — unguarded duplication of the tree. It is orientation that an agent reads before it knows enough to glob, so it earns its place differently from a check that asserted correctness. Raised with Lux rather than taken unilaterally.
- **Verified:** `pnpm lint` passes as `eslint . && pnpm lint:dates`, `pnpm typecheck` 0, `pnpm test` 233/233, `package.json` re-parsed as JSON, and no dangling reference to `lint:agents` or `validate-agent` anywhere outside the historical log entries.
- Open: whether to trim the Project Structure map itself. Rides PR #136.
- Files that matter: package.json, AGENTS.md, CHANGELOG.md.

## 2026-09-21 — `pnpm typecheck` works on a fresh clone

- Changed: `pnpm typecheck` is `next typegen && tsc --noEmit`. It was the bare `tsc`, and on any tree where nothing had generated `next-env.d.ts` it failed with two `TS2307` errors on the `*.webp` static imports in `components/layout/site-backdrop.tsx` — imports that are correct, in a component nobody had touched.
- **The chain, since it took a minute to see and will take the next reader the same minute.** `next-env.d.ts` carries `/// <reference types="next/image-types/global" />`, which is what declares `*.webp` and friends as modules. `tsconfig.json:32` includes the file, `.gitignore:35` ignores it, and Next writes it. So a fresh clone has a `tsconfig` pointing at a file that does not exist yet, and `tsc` alone cannot fix that. Nothing here was broken; the types had simply never been generated.
- **Why `next typegen` and not the alternatives.** Next 16 ships `typegen` as a first-class command — "Generate TypeScript definitions for routes, pages, and layouts without running a full build". Measured: 0.33s warm, and 9.5s for `typegen && tsc` on a tree with no `.next/` at all, against 2.4s for warm bare `tsc`. So ~0.3s is the standing cost of making the command correct. Verified it needs no environment configuration — `next.config.mjs` reads no env, and there is no `.env.local` in this container, so it works on a clone with nothing set up.
- **Ruled out** committing a hand-written `*.webp` module declaration: it would duplicate what `next/image-types/global` already declares and drift from it. **Ruled out** switching the component to string `src` paths — that discards the static-import benefits (intrinsic dimensions, and `next/image` typing) to work around a missing generated file. **Ruled out** un-ignoring `next-env.d.ts` and committing it: Next's own header says the file should not be edited, and it now imports `./.next/types/routes.d.ts`, which is build output and genuinely does not belong in git.
- **Verified:** `pnpm typecheck` from simulated fresh-clone conditions (`rm -rf .next next-env.d.ts`) exits 0 — this is the case that used to fail, and it was reproduced failing first. `pnpm lint` green, `pnpm test` 233/233. `package.json` re-parsed as JSON after the edit. The pnpm banner still prints the version, so the release checklist's free-version-check note at AGENTS.md:344 still holds.
- Also settled a question from Lux worth recording because the name invited it: `scripts/validate-agent-parity.mjs` no longer exists — it became `validate-agent-map.mjs` in the previous commit. It never had anything to do with the removed CSV feature. `csv-parser.ts` appears in it once, in a comment, as the *example* that motivated the check: the file was deleted in 0.31.1 while the Project Structure block kept advertising it, because the check then compared directories rather than filenames. The removed feature is the reason the guardrail exists, not a thing it depends on. No live reference to `csv-parser` remains anywhere outside that comment and the historical log entries.
- Open: nothing. Both changes ride PR #136.
- Files that matter: package.json, AGENTS.md, CHANGELOG.md.

## 2026-09-21 — One agent file

- Changed: `CLAUDE.md` is gone and `AGENTS.md` is the single entry point. The two were byte-identical below the H1 — 485 lines carried twice, with `scripts/validate-agent-parity.mjs` in `pnpm lint` to stop them drifting. Claude Code 2.1.277 falls back to `AGENTS.md` when a folder has no `CLAUDE.md`, which removes the reason the copy existed.
- **The parity script was not deleted, because parity was only half its job.** The other half checks that the `## Project Structure` block names files that are actually on disk — the check that exists because `csv-parser.ts` survived its own deletion in 0.31.1, when the validation looked at directories and not files. It is now `scripts/validate-agent-map.mjs`, still wired to `pnpm lint` and `pnpm lint:agents`, with the parity and title-pair logic removed and the missing-`AGENTS.md` guard kept. Deleting the whole script would have thrown away a working guardrail to celebrate removing a file.
- **Verified:** `pnpm lint` passes end to end (eslint, date contract, agent map). `pnpm test` — 233 tests, 22 files, all passing. The map check was verified as a *mechanism*, not just observed green: renaming `date-utils.ts` to `date-utils-GONE.ts` in the structure block made it exit 1 naming that file, and `AGENTS.md` was then confirmed restored byte-for-byte.
- **`pnpm typecheck` passes — but it failed first, for a reason worth recording.** On a cold container it reported two `TS2307` errors on `.webp` imports in `components/layout/site-backdrop.tsx`. Reproduced on a stashed, pristine tree, so it predated the change; no `.ts`/`.tsx` file was touched here. Cause: `next-env.d.ts` supplies the image-module declarations, `tsconfig.json:32` includes it, `.gitignore:35` ignores it, and Next generates it on first `dev`/`build`. This container had never installed dependencies or built, so it did not exist. `pnpm build` then succeeded (all routes compiled, `ƒ Proxy (Middleware)` as expected), wrote the file, and `pnpm typecheck` went green. For any future session that starts cold and sees a red typecheck: run a build first rather than hunting a type error that is not there.
- **Ruled out** keeping a two-line `CLAUDE.md` that `@`-imports `AGENTS.md`. It would survive an older CLI and a `/config` toggle turned off, where the bare fallback does not, and it is not really duplication. Rejected because Lux asked to consolidate, the version here is already past 2.1.277, and a pointer file is a third state to reason about — but it is the mitigation to reach for if an agent ever shows up with no instructions loaded, so it is recorded rather than dropped.
- **Ruled out** touching `lib/changelog.ts` or bumping the version. The in-app changelog is Spanish, household-facing, and about what the app does; repository tooling has no place in it. No release is being cut, so `CHANGELOG.md`'s `[Unreleased]` is the whole obligation.
- Left alone deliberately: every historical `CLAUDE.md` mention in the older journal entries below and in `CHANGELOG.md`'s shipped releases. Those record what was true when they were written. `docs/README.md`'s removal table had a live clause ("`CLAUDE.md` y `AGENTS.md` son las que un agente carga") and that one was corrected; "Tercera copia" stays, because it was the third copy on the day it was removed.
- Open: nothing blocking. The one thing not verifiable from inside this session is the fallback itself — instruction loading happens at session start, and this session started with `CLAUDE.md` still present. The CLI version was confirmed directly as 2.1.278, past the 2.1.277 that introduced it; the binary at `/opt/claude-code/bin/claude` is packed and could not be inspected for the string. First cold session on this branch is the real test.
- Files that matter: AGENTS.md, scripts/validate-agent-map.mjs, package.json, CHANGELOG.md, docs/README.md.

## 2026-09-21 — 0.33.0, "Una Sola Cara"

- Changed: version bumped to **0.33.0** in the three places — `package.json`, `APP_VERSION` plus a new entry in `lib/changelog.ts`, and the `CHANGELOG.md` heading.
- **Minor rather than patch, and the commit carrying it is typed `fix:`.** The literal mapping in CLAUDE.md would make this 0.32.1. Taking the minor anyway: the favicon changes for every user — browser tab, bookmark, phone home screen — and `pnpm icons` is a new command. Lux named 0.33.0 when asking for the release, which settles it, but the reasoning is recorded because the commit type and the version disagree and the next reader deserves to know that was deliberate.
- **The bump does real work here rather than being bookkeeping.** `lib/favicon.ts` cache-busts every icon URL with `?v=${APP_VERSION}`, so shipping the new mark without bumping would leave browsers serving the house pictogram from cache. This is the one release where forgetting the version would have silently undone the change it ships.
- The in-app entry warns that a saved bookmark may keep the old icon until the browser re-requests it, which is true and is the one thing a household user might notice and wonder about.
- No migrations in the range, verified against `supabase/migrations/`.
- Files that matter: package.json, lib/changelog.ts, CHANGELOG.md.

## 2026-09-21 — One logo, and a docs tree I had walked straight past

- Closed the logo divergence. The sidebar showed the `HI` ledger monogram; the favicon — the browser tab, the bookmark, the phone home screen — showed an unrelated house-with-bars pictogram in `#8b2e2e`, a red found nowhere in the palette. They diverged because **nothing generated one from the other**, so `scripts/generate-icons.mjs` (`pnpm icons`) is now that missing link: one block of geometry, four files out.
- **The favicon is a reduced mark, and rendering decided that rather than taste.** I built three candidates and looked at them at 64, 32 and 16. The full monogram — frame, crosshair, register tick — is unreadable at 16px, which is the size a favicon is actually seen at. A stripped version with the `I`'s serifs kept reads cleanly; a further-stripped one with the `I` as a plain bar reads marginally better still but stops being the mark. Took the middle one.
- Colour inverts against the **browser chrome**, not the app's theme: light chrome gets a dark plate. That is what the old favicon did and it is right — a favicon lives in someone else's furniture. `apple-icon.png` is now a full-bleed square, because iOS masks its own corners and the old file baked rounded ones in, getting rounded twice.
- **Corrected the kit I had already handed over.** `Brand/icon-app.svg` shipped as the framed version, which is the one that fails at 16px. Regenerated, and its README now states the reduction as a rule rather than leaving the next person to rediscover it.
- **Found by accident, and it is the second time today I made the same class of mistake.** `docs/superpowers/` holds 30 files and **16,052 lines** of implementation plans and design specs for features that all shipped — member permissions, request notifications, the Activos redesign, projection KPIs, the dashboard KPI row, the environment badge, the very favicon I was replacing. My 0.32.0 prune claimed to have swept the documentation and never saw them, because it ran `ls docs/*.md` and did not recurse. Earlier the same day I checked the architecture map against *directories* and missed a stale *file*. Both times the check was narrower than the claim I made from it.
- **Ruled out keeping any of it.** These are brainstorm-plan-implement artifacts. Once the feature exists the code is the truth and the plan is history, which is what git is for. `docs/README.md` records the removal with the command that brings any of them back. `docs/` is now 11 files and an images folder.
- The 29 remaining `components/ui/` files: **all reachable, nothing left to remove**, and nothing else in the tree is unreachable either. The shadcn surface went 62 → 29 in 0.32.0 and every survivor is used.
- **A bug in my own analysis, caught because the output was implausible.** The first reachability run reported `app/layout.tsx` as unreachable, which cannot be true. My entry-point regex required a directory segment between `app/` and the filename, so the root layout and everything it imports were never walked. The 0.32.0 run had it as an explicit entry and was sound; this run had dropped it. Fixed, re-run, and the answer changed from "2 dead" to "0 dead".
- Verified: typecheck, lint with both guards, 233 tests, a full build, every relative markdown link resolving, and the icons inspected at 16, 32 and 180 rather than assumed from the generator's log.
- Files that matter: scripts/generate-icons.mjs, public/icon.svg, public/*.png, docs/README.md, package.json.

## 2026-09-21 — 0.32.0, "Limpieza de Primavera"

- Changed: version bumped to **0.32.0** in the three places it now lives — `package.json`, `APP_VERSION` and a new entry in `lib/changelog.ts`, and the `CHANGELOG.md` heading. The fourth place, the README footer, was removed earlier today precisely so this would be a three-step job.
- **Minor rather than patch, against the letter of the rule.** CLAUDE.md maps `fix:` to patch and `feat:` to minor, and this release has neither — six commits typed `chore:`, `docs:` and `refactor:`. But it removes an admin route, removes a feature, and drops 22 dependencies from the install surface. Patch means "nothing changed but bugs", and that is not what happened. Recorded here because the mapping did not decide it; judgement did, and the next person deserves to know which.
- The in-app entry says the one thing true for a household user: the **Diseño** section is gone from Administración. Everything else moved beneath the floor. Titled for the date — 21 September is the first day of spring in Buenos Aires, and this was a cleanup.
- No migrations in the range, so step 4 of `docs/11-release-notes.md` is a genuine no-op again, verified against `supabase/migrations/` rather than assumed.
- Files that matter: package.json, lib/changelog.ts, CHANGELOG.md.

## 2026-09-21 — Dead code, and documentation that taught what the project rejected

- Continued the trimming pass. A **reachability walk of the import graph** from Next.js's real entry points found 38 unreachable modules where a grep-based scan had found 29: a file imported only by other dead files still looks used, and `components/ui/` held a whole cluster of those.
- Removed 39 files and **22 dependencies**. Notables: `chart.tsx`, the shared Recharts wrapper, which neither real chart consumer went through; `components/ui/use-mobile.tsx` and `use-toast.ts`, byte-identical duplicates of the `hooks/` versions everything imports; `lib/supabase/proxy.ts`, the fourth Supabase client, which has had no caller since the root proxy became a no-op pass-through; and `styles/globals.css`, orphaned and 241 lines adrift from the one that ships.
- **Ruled out removing `react-dom`**, which the scan flagged because nothing imports it directly. It is React's runtime peer. A dependency scan measures imports, not need, and the difference is a broken install.
- The prune exposed five false claims in the agent files, the largest being **"Forms: React Hook Form + Zod"** — RHF was in `package.json` and imported by nothing. The forms use React state and Server Actions; Zod validates server-side.
- **A correction to my own previous commit.** I claimed the architecture map was verified against the tree, but the check I ran compared *directories*, so `csv-parser.ts` survived its own deletion by a commit. The parity validator now checks the map at file level and fails on any name that is not there, with a remedy message that fits which of the two checks failed. Verified by planting a ghost entry.
- **The documentation taught patterns the project had rejected.** `docs/04-development-guide.md` had a 55-line React Hook Form tutorial using two packages now removed — following it failed at `pnpm install` — and its state section recommended **Zustand**, which `docs/02-architecture.md` has a section explaining why the project does not use. `docs/02-architecture.md` carried the same RHF example. All three replaced with what the code does.
- Local setup is now **one path**: `docs/01-getting-started.md`, 254 lines to 128, with the per-platform difference reduced to a `DOCKER_HOST` table. It said **Node 18**, which is simply wrong — Next 16 requires 20.9 and the app will not start — so the version is corrected and an `engines` field now enforces it. It also recommended `supabase db reset` for two platforms while correctly warning against it for the third; reset destroys data and has no place in a setup guide. The agent files' 46-line duplicate of all this became a 15-line pointer plus the three facts worth carrying.
- `docs/10-troubleshooting.md`: 712 lines to 222. Kept the seven entries that are specific to this project and still true — the HS256 JWT failure, the Podman bind-mount, the GoTrue NULL-to-string 500, the reset-wipes-data trap, the first-user-admin promotion, and two app-level ones. Dropped 25: generic answers any search engine gives better, plus two that had stopped being true (email confirmation, which the app no longer sends, and CSV import, removed hours earlier).
- Verified: typecheck, lint with both guards, 233 tests across 22 files, a full build with 22 fewer dependencies, and a repo-wide sweep confirming every relative markdown link resolves and nothing still references a removed module.
- Files that matter: scripts/validate-agent-parity.mjs, docs/01-getting-started.md, docs/10-troubleshooting.md, docs/04-development-guide.md, docs/02-architecture.md, package.json.

## 2026-09-21 — The documentation pass, and what reading it turned up

- Asked by Lux: move the design reference into his Obsidian vault, remove it from the app, then a readability and pruning pass over the documentation and the codebase.
- **The vault drop-in could not be written directly.** The vault is at `/Users/luxsolari/Documents/Obsidian/Personal/04-Programming-craft` — a macOS path on his machine. This session runs in a remote Linux container with no `/Users` at all, confirmed rather than assumed. Built the folder with that exact structure and handed over a tarball instead.
- Brand assets: the geometry now lives in one file, `Brand/mark.svg`, and four variants are baked from it, which is the whole answer to "why is there a different logo every time" — there was no single source, so each surface grew its own. **Rendering them caught two traps that reasoning had not.** `currentColor` does not cross an `<img>` or `<object>` boundary, so the adaptive and single-colour variants are invisible on a dark ground unless inlined; and `prefers-color-scheme` follows the OS rather than the page, so the themeable master would disagree with the app's own light/dark toggle. Both are written into `Brand/README.md`. The contact sheet is self-contained for the same class of reason: `fetch()` is CORS-blocked on `file://`, so a sheet that fetched its own assets would have rendered for nobody.
- **Found while writing it: the app ships two different logos.** The sidebar and login show the `HI` monogram; the favicon — so the browser tab, the bookmark, the phone home screen — is a house-with-bars pictogram in `#8b2e2e`, a red that appears nowhere in the palette. `Brand/icon-app.svg` is the replacement, but adopting it means regenerating four files in `public/` and is a deliberate change, not a cleanup to slip in here.
- Removed `/admin/sistema/tri-swiss` and pruned `docs/DESIGN_SYSTEM.md` from 356 lines to 187 — out went a current-state inventory measured against 0.28.0, seven phases of dated checkpoints, a planned commit sequence already committed, and verification gates duplicating CLAUDE.md. Sections renumbered 1–8 rather than jumping 7 to 12.
- Three factual errors in the agent files. `.env.example` exists and they said it did not. The release checklist named two version locations out of four. And **`NEXT_PUBLIC_SITE_URL` was documented in five places and read by none** — its only consumer, `getRedirectUrl`, went with email confirmation in 0.30.0, while `.env.example` still justified it as being for "links de confirmación por email".
- **Parity between CLAUDE.md and AGENTS.md is now a mechanism rather than a promise.** `scripts/validate-agent-parity.mjs` runs in `pnpm lint`, fails on any divergence and names the first differing line; verified by introducing a divergence, watching it fail, and restoring. **Ruled out** extracting the architecture map into `docs/`, on evidence: the inline map was tested against the real tree — every directory it claims exists, nothing under `app/(dashboard)` is unlisted — so it is duplicated but correct, and agents auto-load these two files and not `docs/`. Trading a correct map for an indirection would make the common case worse to fix the rare one.
- Documentation: 2292 lines out, 90 in. Five documents removed, the largest a 923-line investments design doc still marked "Draft for review" for a target sixteen minor versions ago, and the most surprising a **693-line third copy of the agent guidance in Spanish** that nothing loads. `docs/README.md` indexes what remains and names each removal with the git commands to restore it. Two dead links predating the pass pointed at an `05-api-reference.md` that was never written; every relative markdown link in the repository now resolves, swept and verified.
- The README lost 119 lines to files that already said the same thing, and its footer version line went with them. That was the fourth place the version lived and the one that went stale, sitting on 0.30.0 while the app reported 0.31.0 — **three places beats four places and a checklist**, so it was removed rather than documented, and the agent files say not to reintroduce it.
- This journal: 699 lines and 83 entries down to 202 and 15 in full, with the other 68 folded into one line each. Decisions and recorded failures were kept deliberately, including the hydration-mismatch entry that corrected an earlier conclusion of mine.
- Dead code: four superseded components and five v0 placeholder assets removed, each confirmed to have a live replacement rather than merely being unreferenced.
- **The CSV import chain took two passes to get right.** `lib/actions/import.ts` has zero call sites and `lib/csv-parser.ts` has exactly one consumer — `import.ts` — so a scan calls both dead. They were not: `git log` shows the code maintained as recently as PR #96, and the CHANGELOG documents its contract. It was a built feature whose UI entry point had gone missing, most likely during the settings recomposition, while the README still advertised it. Deleting it on the scan's word would have destroyed working logic and called it cleanup, so I raised it as a question instead. **Lux answered it in the same sitting — it was needed before, is not now, and he has no plans to reintroduce it — so both modules and the README bullet are gone.** The distinction that mattered is between code a tool says is unreachable and code the owner says is unwanted; only the second is a deletion I can make on my own reading. CSV *export* is untouched: `app/api/export/route.ts` builds its own output and never used the parser.
- Not done, and deliberately: **25 unused `components/ui/*` files**, about a third of the shadcn surface. Removing them means pruning the dependencies they pull in (embla for the carousel, vaul for the drawer, input-otp), which is a package.json change with real risk, and unused components are the normal state of a copy-paste library. It wants its own pass.
- Verified: `pnpm typecheck`, `pnpm lint` with both guards, 246 tests across 24 files, and a full `pnpm build` after the deletions.
- Files that matter: scripts/validate-agent-parity.mjs, docs/README.md, docs/DESIGN_SYSTEM.md, README.md, CLAUDE.md, AGENTS.md, JOURNAL.md.

## 2026-09-21 — 0.31.1, and main catches up with develop

- Changed: version bumped to **0.31.1** in the four places it lives — `package.json`, `APP_VERSION`, a new entry at the head of the `CHANGELOG` array in `lib/changelog.ts`, and the README footer. `CHANGELOG.md`'s `[Unreleased]` block closed as `## [0.31.1] - 2026-09-21` with a fresh empty one above it. Patch rather than minor: all three commits in the block are `fix:`, per CLAUDE.md's SemVer rules.
- The in-app entry is titled "Dónde Estás Parado" and says the one thing that is true for a household user: the sidebar's footer now states the version and the instance, and the colour is the warning. No migrations in the range, so step 4 of `docs/11-release-notes.md` is a genuine no-op rather than a skipped step — verified with `git diff --name-only origin/main..origin/develop -- supabase/migrations/`, which is empty.
- This is the **first `develop` → `main` merge since the branching split**. Everything before it reached `main` as a feature branch merged directly, which is the pattern #120 was declared the last of. Both the household's production deployment and the public demo track `main`, so this merge is what ships.
- Blocked, and not by anything in the repository: **the merged feature branch could not be deleted from here.** `git push origin --delete` fails with `HTTP 403` from the agent proxy on every attempt — four, with backoff, identical error — and the GitHub MCP surface has `create_branch` but no delete. It is a one-click "Delete branch" on the merged PR for Lux. Recorded because it will recur on every branch this session opens.
- Also worth noting about the first attempt at the fix that this release ships: I shortened the badge labels to buy clearance, which treated the symptom. The cause was that the masthead's two-line wordmark leaves no width for any label. Lux said the placement was still off, and he was right. The lesson is not about badges — measuring the thing I changed rather than the thing that was wrong let a partial fix look complete.
- Verified: `pnpm typecheck` (which prints 0.31.1, confirming `package.json` took), `pnpm lint` with the date guard, 246 tests across 24 files, and a full `pnpm build`. `package.json` and `APP_VERSION` agree.
- Files that matter: package.json, lib/changelog.ts, CHANGELOG.md, README.md.

## 2026-09-21 — The badge had no business beside the wordmark

- Lux, on the badge I had just renamed and re-shaped: *"the placing is still a bit off"*. He was right and the earlier fix was addressing the wrong thing — I had bought clearance by shortening the labels, which treats the symptom. The masthead's wordmark is two lines with an unbreakable `INTELLIGENCE` on the second; at `w-64` that leaves no width for any label, so every label length is a compromise and a longer one would reopen it.
- Rendered four placements against the real component rather than describing them — beside the wordmark (today), on the decorative rule below it, a full-width band, and in the footer — across Live/Preview/Demo, light and dark. He picked the footer, restructured: household name on its own line, then `v0.31.0 · ENVIRONMENT` as two chips.
- Changed: `EnvironmentBadge` moved to the footer and the masthead row collapsed back to just the wordmark link. The version, which was a bare span, is now a chip sharing `BADGE_BASE` with the environment. Two answers to "which instance is this" sitting together is better than having them at opposite ends of the sidebar.
- Then, from him: **Preview red and noticeable, Local neutral.** This is the better semantics and it is not a matter of taste — CLAUDE.md records that on the Supabase hobby plan *preview deployments use the production project*, so a throwaway branch build is reading and writing the household's real rows. Preview was the most dangerous of the four and the quietest-looking. It is now solid `--primary`; `Demo` keeps the darker `#8a0303` so the two reds stay distinguishable; `Local` alone stays dashed and muted, as the only environment where nothing is at stake.
- Verified against Chromium at `w-64` and `xl:w-72`, all four variants, light and dark: both chips fit their row with no overflow (`scrollWidth === clientWidth`), the wordmark has 43.8px of clearance where the badge used to sit, and the demo variant renders with `NEXT_PUBLIC_DEMO_MODE=true`. Then `pnpm typecheck`, `pnpm lint` with the date guard, 246 tests.
- Worth recording about the tooling, not the design: the throwaway preview route 404'd after I deleted and re-created it under a running dev server — Turbopack's route manifest went stale and `.next/dev/types/routes.d.ts` was left syntactically invalid, which also broke `pnpm typecheck` in a way that had nothing to do with the source. `rm -rf .next` fixes both. Also: a folder whose name starts with `_` is a Next.js **private folder** and is never routed, which is why the first attempt at `app/(x)/__badge/` 404'd.
- Files that matter: components/layout/sidebar.tsx, CHANGELOG.md.

## 2026-09-21 — The environment badge, measured rather than eyeballed

- Asked by Lux: give the environment badges the same placement treatment as the demo one, and rename **Production → Live**, **Preview → Preview**, **Local development instance → Local**.
- Changed: `EnvironmentBadge` in `components/layout/sidebar.tsx` is now one shape driven by a four-entry variant map. Every badge — Demo included — shares the border, padding and mono/uppercase/tracked type, and differs only in fill: solid where the figures on screen are not the reader's own (`#8a0303` for demo, `foreground` for live), dashed outline for preview and local. It also gained `shrink-0`, matching the `v{APP_VERSION}` span in the same file's footer, so the badge is never the flex item that gives way. One fix covers both surfaces: `mobile-navigation.tsx` renders the same `SidebarNavigation`.
- Verified by measuring, not by looking: stood up a throwaway route rendering three sidebars side by side, drove Chromium over it, and read geometry out of the DOM at 256px (`w-64`) and 288px (`xl:w-72`). The number that matters is the gap between the badge's left edge and the wordmark's *painted* right edge. On an `xl` sidebar: `Producción` **−16.3px** (the badge sat inside the wordmark's column), `Live` **+28.2px**. `Previa` 13.4 → `Preview` 6.0, still clear. `Local` unchanged at 20.8. Badge right edge flush to the padded content box in every case, `scrollWidth === clientWidth` throughout.
- Ruled out, and worth recording because it nearly became a false claim: nothing was ever clipped or overflowing. My first instrument measured the wordmark's inline box, which reports the *allotted* width and not where the glyphs land, so it showed `Producción` with more clearance than `Live` — the opposite of the truth. A `Range` over the text nodes gives the painted extent. The complaint was crowding, and crowding is what the numbers show.
- Also corrected: the shipped 0.31.0 in-app note read "el sidebar dice DEMO donde una instancia normal dice Producción", which `/about` would now contradict. Reworded to name no label.
- A deliberate deviation: **Live / Preview / Local are English in a Spanish UI**, against CLAUDE.md's rule. Lux named the three labels explicitly. They are operational markers for whoever runs the instance rather than household copy, which is the reading that makes the exception coherent — but it is an exception, recorded here so it is not mistaken for drift.
- Verified: `pnpm typecheck`, `pnpm lint` with the date guard, 246 tests across 24 files. Captured the masthead in light and dark, and again with `NEXT_PUBLIC_DEMO_MODE=true` to confirm the demo badge's geometry is byte-for-byte the one Lux already approved (`badgeVsWordmark` −3.8, identical to `Live`).
- Open, for the cleanup pass Lux has queued: **this journal is at 80 entries** against the convention's ~40, so the latest 15 should stay in full and the rest fold into one-line summaries. Left alone here rather than burying it in a badge diff.
- Files that matter: components/layout/sidebar.tsx, lib/changelog.ts, CHANGELOG.md.

## 2026-09-21 — The demo did not say it was a demo on the one screen that mattered

- Found, from a screenshot Lux sent: the public demo's **login page carried no demo indication at all**, and no hint of what to type. `DemoBanner` rendered only inside `app/(dashboard)/layout.tsx`, so everything under `app/auth/` — the first screen any visitor sees — was bare. A stranger arriving at the demo got a login form for an app they had never heard of, with no credentials.
- Changed: a new `app/auth/layout.tsx` puts the banner on every auth page; the login page prints the demo account and password when the flag is on, and drops the "crear cuenta" link, since nobody can register on a demo; the sidebar's environment badge reads **DEMO** where it previously read **Producción** — the demo deploys as a Vercel production environment, so that label was true of the deployment and misleading about the data. The banner itself is now blood red, larger, bold, white-on-red, with the tracking dialled back from `0.2em` to `0.1em` because extreme letter-spacing at 0.65rem was most of why it was hard to read.
- Removed from the banner: "lo que cargues con demo@ejemplo.com se borra periódicamente". Lux called it unnecessary and he is right for a stronger reason than convenience — it promised something impossible. The published account is a `viewer`, RLS refuses it every insert and update, so there is nothing a visitor could add for the reset to take away. The hourly job still runs (a viewer can edit its own display name and preferences) but that is housekeeping, not a warning.
- Verified by looking, not asserting: captured the login and the dashboard against the local stack with `NEXT_PUBLIC_DEMO_MODE=true`. Banner present on both, credentials block rendering, `DEMO` badge in the sidebar, "crear cuenta" gone. Then `pnpm typecheck`, `pnpm lint`, 246 tests.
- A small self-correction worth recording: I removed `DEMO_ACCOUNT_EMAIL` from `lib/demo.ts` as dead code when the banner stopped using it, then reinstated it — with `DEMO_ACCOUNT_PASSWORD` — ten minutes later when the login page needed both. The removal was right at the time and the reinstatement is not a reversal of judgement, but it is churn that a moment's thought about where this was heading would have avoided.
- Folded into 0.31.0 rather than shipped after it: this is the demo release, and demo labelling belongs in it. Shipping 0.31.0 and immediately needing 0.31.1 for the banner would have been worse.
- Files that matter: components/demo/demo-banner.tsx, app/auth/layout.tsx, app/auth/login/page.tsx, components/layout/sidebar.tsx, lib/demo.ts.

## 2026-09-21 — 0.31.0, the release that makes the project public

- Changed: version bumped to **0.31.0** in the four places it lives — `package.json`, `APP_VERSION` in `lib/changelog.ts`, a new entry at the head of that file's `CHANGELOG` array, and the README footer. `CHANGELOG.md`'s `[Unreleased]` block closed as `## [0.31.0] - 2026-09-21` with a fresh empty `[Unreleased]` above it. Minor rather than patch: the block contains `feat:`-class additions (the seed, the screenshot command, demo mode), and per CLAUDE.md a `feat:` is a minor bump.
- The in-app entry says what is actually true for a household user, which is **nothing**. The work in this release is the seed, demo mode, screenshots, the portfolio fixes to fabricated data, and documentation; none of it changes the app a household runs. So the entry is framed as the project going public — titled "Puertas Afuera" against 0.30.0's "Puertas Adentro", since that release closed registration and this one opens the project — and says plainly that inside the house nothing changes. Dressing developer tooling up as user-facing features would have been the easy lie.
- Verified: `pnpm typecheck` (which now prints 0.31.0, confirming package.json took), `pnpm lint` with the date guard, 246 tests across 24 files. `package.json` and `APP_VERSION` agree.
- Noted for the cleanup pass Lux has queued: the version now lives in **four** places, and CLAUDE.md's release checklist names only two of them (`lib/changelog.ts` and `package.json`). The README footer and the `CHANGELOG.md` heading are maintained by hand and will keep going stale — the README's was still on 0.30.0 when I found it.
- Files that matter: package.json, lib/changelog.ts, CHANGELOG.md, README.md.

## 2026-09-21 — The public demo had an admin behind a published password

- Found, by Lux: the README publishes `demo-1234` for `ana`, `bruno` and `clara`, and the seed had been giving the public demo those same passwords. `ana` is an **admin** and `bruno` a **member**. So anyone who read the documentation could sign into the public demo as an administrator, and the damage would have been permanent: `02-reset-job.sql` deletes rows `WHERE created_by = demo_id` — the published account and nothing else — so a household deleted as `ana` would not have come back on the hour. Only a re-seed would. The whole viewer-only design covered the published account and never looked at the two privileged accounts standing next to it. My oversight, not the seed's.
- Changed, live first: rotated `ana`, `bruno` and `clara` on the demo project to `crypt(gen_random_uuid() || gen_random_uuid(), gen_salt('bf', 10))` — a password that exists nowhere, including here. Verified with `encrypted_password = crypt('demo-1234', encrypted_password)`: false for those three, still true for `demo@ejemplo.com`, which is correct since that one is a viewer whose writes the reset job does sweep.
- Changed, then in code so a re-seed cannot reopen it: `--demo` gives the household accounts `unguessablePassword()`, generated in-process and never printed; without `--demo` they keep `demo-1234`, which Lux asked for explicitly as local convenience. The closing summary differs per mode rather than printing a password that will not work.
- Caught before shipping: the first version of that change read a `demo` variable that did not exist — `--demo` had only ever been tested inline via `process.argv.includes`. `node --check` passes it happily, since it is a reference error and not a syntax error; a grep for the binding is what surfaced it. `--demo` is now read once alongside `reset` and `remote`.
- Verified: both modes run end to end against the local stack and print the right summary. **Not** verified locally: that the passwords are actually enforced — the Docker-free gateway shim accepts any password by construction, so it cannot test this. The enforcement proof is the live rotation above, done with `crypt()` against the real GoTrue hashes.
- Also corrected: the file header claimed this data "only ever exists on a local stack", which `--demo` had made false months of reasoning ago.
- Files that matter: scripts/seed-demo.mjs, supabase/demo/README.md, README.md, CHANGELOG.md.

## 2026-09-21 — The demo is public, and the README review found six things wrong

- Changed: the README links the demo and six factual errors are fixed. **"No hay forma de forzarlo"** about the seed's localhost guard was false — `--remote` exists, and the README contradicted `supabase/demo/README.md` on it. **The platform-notes pointer sent readers to Troubleshooting for WSL2**, which has zero mentions of WSL; those notes are in `docs/01-getting-started.md`. The **Podman bind-mount footgun** (`mkdir -p supabase/{snippets,functions,schemas}` before the first `supabase start`, or it fails *after* applying every migration and rolls back) was in the agent files but nowhere a contributor would look. The **"Deployed on Vercel" badge** pointed at a `vercel.com/...` dashboard URL only Lux can open. **"Aplicación en Producción"** pointed at his household instance, which sits behind Vercel Authentication — a dead end for every reader, now replaced by the demo plus a line saying why there is no production link. The **contributing flow** still said branch-and-PR without naming a base, predating the develop/main split. Also corrected the first-run description: the app redirects to `/auth/login` and offers "Crear cuenta de administrador" there; it does not land on `/auth/setup` directly.
- Verified: every relative link in the README resolves (16 of 16), the linked docs all exist, and the demo project's state through the Vercel API — `ssoProtection: enabled: false` and Branch Tracking off, both confirmed by `updatedAt` moving.
- The demo is live and correct. After the merge and backport, Lux re-seeded twice: the first run used a stale checkout and reproduced the exact pre-fix data (`cost_basis_ars` populated, positive buy movements, 278 transactions, 0 projected), which the numbers gave away immediately. Cleared it again through the Supabase connection — he has no `psql` locally — and the second run, with the right project's secret key, matches the local verification exactly: `cost_basis_ars` 0, buys −2.780, 287 transactions, 9 projected, snapshots continuous 3.400 → 4.553,96, bitcoin priced so BTC values live. `/activos` reads +US$357,00 (+12,8%).
- Found by him, not me: the preview-deployments setting is **Settings → Environments → Preview → Branch Tracking**, not under Git where I sent him. Recorded in the demo runbook along with the CLI and API equivalents for both toggles.
- Ruled out: `vercel.json`'s `git.deploymentEnabled` for disabling previews. It lives in the repo and both Vercel projects build from that same repo, so it would have killed previews for the household project too — the one place they are wanted.
- Open: nothing on the demo. It is public, seeded, on `main`, with no service-role key and the hourly reset job running.
- Files that matter: README.md, supabase/demo/README.md.

## 2026-09-21 — The demo was 500ing, and the reason was in the runtime logs

- Found: the demo deployment returned 500 on every request, on both the `develop` production build and the branch previews. Not a guess — Vercel's runtime logs said `Exception in getCurrentProfile: Error: Missing Supabase environment variables`. **The demo project has no Supabase environment variables set at all.** Flagged earlier as needed, but unverifiable from here because listing env vars is one of the things that 403s.
- Changed: removed the codebase's last `[v0]` debug log (`lib/supabase/server.ts`). It was a `console.warn` immediately before a `throw` carrying the same information, so it fired seven times per request on the broken deployment while adding nothing the error did not. Its content moved into the thrown error, which now names both variables and warns that `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is not the `ANON_KEY` name Supabase's docs use — the trap CLAUDE.md already documents, and the likeliest way to hit this error with variables apparently set.
- Verified: `pnpm typecheck`, `pnpm lint` with the date guard, 246 tests. A repo-wide grep confirms no `[v0]` string remains in any `.ts`, `.tsx` or `.mjs`.
- Ruled out, and tested rather than assumed: setting the variables through the Vercel connector. `create_project_env` returns 403, and so does `filter_project_envs` — on the **old** project as well as the new one, which rules out the new project being outside a per-project grant. The connector has read scopes (project metadata, deployments, runtime logs all work) but no `projectEnvVars` scope and no project write. Four distinct calls now confirm the boundary. Re-authorizing the Vercel connector with write scopes would lift it; until then every Vercel setting is Lux's to click.
- Noted, not changed: `client.ts`, `proxy.ts` and `admin.ts` all use `!` assertions with no guard, unlike `server.ts`. They still fail closed, because supabase-js itself throws `supabaseKey is required.` at construction — verified earlier — but the message is less useful. Left alone as out of scope.
- Open: the three variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_DEMO_MODE`) still need setting, and then a **redeploy** — `NEXT_PUBLIC_*` is inlined at build time, so adding them to an existing deployment changes nothing, which is how this looks fixed while staying broken.
- Files that matter: lib/supabase/server.ts, CHANGELOG.md.

## 2026-09-21 — The branching model is written down, and the unseeded demo fails closed

- Changed: `CLAUDE.md`, `AGENTS.md` (bodies kept identical) and `docs/04-development-guide.md` now state the branching model Lux settled: `develop` is the default branch where work lands and where Vercel previews come from; `main` is the release branch that `develop` merges into when a version ships, and that both the household deployment and the demo project track. All three said "branch from `main`", which had been wrong since `develop` became the default.
- Verified, and worth having checked: **the unseeded public demo cannot be claimed by a stranger.** After the clear, the demo project's only profile is the `is_system` placeholder, and `is_onboarding_complete()` is `EXISTS (SELECT 1 FROM profiles WHERE NOT is_system)` — so it reads false and the login page offers "Crear cuenta de administrador" to anyone. That path goes through `lib/actions/setup.ts:47 → createAdminClient()`, and the demo has no `SUPABASE_SECRET_KEY`. The runbook asserted this "fails closed"; it is now tested rather than asserted — `createClient(url, undefined)` throws `supabaseKey is required.` at construction, since the `!` in `admin.ts` is a TypeScript assertion that is erased at runtime and buys nothing. Vercel Authentication being on also covers the window, but that is belt to this braces and is about to be turned off.
- Open, unchanged and all his to click: the demo project still has Vercel Authentication on, preview deployments on (my `dd3f74c` push built there, and the PR now carries two pending Vercel checks — the double-build made visible), and its production branch is still `develop` rather than `main`. Its production domain is now `home-intelligence-demo.vercel.app`.
- Open, needs a decision: **PR #120 targets `main`.** Under the model just settled, feature work lands on `develop` first and reaches `main` at release. Re-targeting is a one-field change but it is Lux's PR and his release call, so it is raised rather than taken.
- Open: the demo project has schema and taxonomy but no household, so it shows the first-run wizard until `pnpm seed:demo --demo --remote` runs. No clear needed first — the project is empty, so `--remote` will not refuse it.
- Files that matter: CLAUDE.md, AGENTS.md, docs/04-development-guide.md.

## 2026-09-20 — The demo project exists, the stale data is gone, and --reset was eating the placeholder

- Changed: `--reset` no longer deletes the "Usuario Eliminado" placeholder. It called `auth.admin.listUsers()` and deleted every row returned; `20230101000038_deleted_user_placeholder.sql` gives that account an `auth.users` row **and** a profile, so the reset cascaded away the account that inherits records whose creator was deleted, and nothing short of replaying the migrations restored it. The seed's own comment asserted the opposite — "a synthetic profile with no auth.users row" — which is how the bug survived being written. Found by reading the live demo project's remaining users after the clear, not by reasoning about the code.
- Verified: the placeholder was restored locally from its migration, then `--reset --demo` was run against it. Before the fix a reset left 4 users and 4 profiles; after, 5 and 5, with `is_system` intact. Then `pnpm lint` with the date guard and 246 tests.
- Changed, second: the demo Supabase project (`fbyklapnjxhbtmwjsdnj`) was cleared with `03-clear-seed.sql` on Lux's go-ahead. Every finance table is at zero and the four `@ejemplo.com` accounts are gone; the 36 categories, 9 subscription_categories and 11 settings stayed, as designed. **The blog is untouched** — 10 articles, 106 photos, 6 galleries, 3 archives, 9 text entries, 12 image assets, 4 photo types, matching what was recorded before any of this began. The two surviving `auth.users` rows are Lux's own account (no profile, so never in the script's reach) and the placeholder.
- Blocked, and not by anything that will change: **the Vercel connection here is read-only.** `create_project`, `update_project` and listing project env vars all return 403; retried after Lux said to go ahead, with the same result. He created `home-intelligence-demo` (`prj_MRK3BWRkcxwA5OEV78vTmrJsttf1`) himself and its initial deploy was automatic.
- Open, all three his to click: Vercel Authentication is still on (`ssoProtection: all_except_custom_domains`), which puts a `.vercel.app` demo behind a login wall; preview deployments are still enabled, so `claude/jolly-dijkstra-piw5wm` built inside the demo project and every future push builds twice; and its production branch is `develop` while PR #120 targets `main`. He chose **demo tracks `main`**, so that setting has to change rather than the PR. `CLAUDE.md` says "Branch from `main`" while the repo's default branch is `develop` — inconsistent, and worth settling in the same pass.
- Also open: the demo project now has schema and taxonomy but **no household**, so it will land on the first-run wizard until `pnpm seed:demo --demo --remote` runs with the service key. That is the intended intermediate state, not a fault.
- Files that matter: scripts/seed-demo.mjs, supabase/demo/03-clear-seed.sql, supabase/demo/README.md, CHANGELOG.md.

## 2026-09-20 — The demo's Vercel project is blocked on a permission, and re-seeding got a door

- Changed: `supabase/demo/03-clear-seed.sql`, and the runbook's Vercel section rewritten from a variable table into the four settings that actually make the demo a separate, public thing. The one worth naming: **new Vercel projects inherit the team default for Deployment Protection, which here is Vercel Authentication on at `all_except_custom_domains`** — and a `.vercel.app` URL is not a custom domain, so a "public" demo created with the defaults would sit behind a login wall. Also: production branch `main`, preview deployments **disabled** (both projects watch the same repository, so otherwise every push to every branch builds twice), Node 24.x to match the household project, and an explicit instruction not to attach the Vercel–Supabase integration, which would inject a secret key the demo is designed not to have.
- Blocked: **I cannot create the Vercel project.** `create_project` returns `403 forbidden — "You don't have permission to create the project."`, `create_git_project` fails its own lookup, and `get_auth_user` 404s, so this connection is scoped below project creation. It reads projects and teams fine. Nothing was half-created — the team still has exactly its three projects. The settings are in the runbook so the click-through is not a chat message that scrolls away.
- Changed, second: re-seeding the demo had no path. `--remote` refuses a target that already holds accounts and refuses `--reset` alongside it, which is the guard working as designed, but it left the stale demo data with no way forward. `03-clear-seed.sql` is that way: it deletes only the finance tables and the four `@ejemplo.com` accounts, and refuses if any profile exists that the seed did not create. Deliberately not solved by loosening the seed's guard — the guard's value is that it has no exceptions.
- Verified: the whole loop, locally. Clear (13/4/3/6/283/6/52 rows, then 4 auth users) → `pnpm seed:demo --demo` **without** `--reset` → full household back. The 36 migration-seeded categories and the settings survive, as intended, since the seed reads the first and upserts the second. Then the guard itself, because an untested refusal is worth nothing: an unrelated account was inserted, the script **refused by name and id**, and the transaction rolled back with all 287 transactions intact. Against the live demo project the guard's predicate was run read-only and returns no strangers — which also confirms the blog's own admin account has no `profiles` row, so it is not in the script's reach at all.
- Open: the demo project's data is still stale (278 transactions, 0 projected, the double-counted cost basis). Clearing it is a destructive write on a project the blog also lives in, so it waits for Lux to say go rather than being done on my own initiative. Order once he does: merge #120, clear, re-seed, then create the Vercel project — which only then has code on `main` worth deploying.
- Files that matter: supabase/demo/03-clear-seed.sql, supabase/demo/README.md, CHANGELOG.md.

## 2026-09-20 — The screenshots exist, and taking them found the seed lying

- Changed: `docs/images/` now holds seven captures and the README embeds them, replacing the GitHub CDN screenshot of Lux's own instance. Taking them exposed three defects in the seed, all fixed. **The portfolio was double-counting its cost basis**: it filled `cost_basis_ars` *and* `cost_basis_usd` for the same purchase, and `deriveInvestmentData` adds both legs into one cost — so `/activos` reported **−US$1.482,73 (−32,1%)** next to a rising valuation curve. The app's own `createAsset` writes one leg or the other (`costArs = costCurrency === "ARS" ? amount : 0`), never both. Buy movements were positive and double-legged too, so a purchase *increased* the cartera's cash. **The valuation series was anchored to deployed cost** (2.780) while `snapshotInvestmentValuations` records cash + positions, so the first live snapshot drew a cliff from 3.379 to 13.351. **`/proyecciones` was an empty state**: the seed wrote `is_projected: false` for every row, and that page opens on next month. It now writes next month's fixed commitments as projections.
- Also fixed: `--reset` had never been exercised and did not work. It cleared `transactions` before `accounts`, and `protect_account_opening_balance_transaction()` rejects a direct delete of a "Conciliación inicial" row — it only permits the mutation at `pg_trigger_depth() >= 2`, i.e. as a cascade from the accounts trigger. Dropping accounts first sweeps them. `capture-screenshots.mjs` matched the login button with `button[type="submit"]`, which matches nothing: sign-in is a Server Action bound with `formAction`, so the button carries no `type`. And `--scale` now defaults to 1 rather than a hardcoded 2 — the full run was 38 MB at 2x against 13 MB at 1x, and every regeneration leaves that in git history forever.
- Verified: end to end against a browser. `/activos` now reads **+US$357,00 (+12,8%)** on a 2.780 cost basis, which is 3.137 − 2.780 computed by hand, and the app's own live snapshot wrote 4.553,96 for today — the same figure the seed's last synthetic point carries, so the curve is continuous. `/proyecciones` shows nine October rows with its KPIs populated. Then `pnpm typecheck`, `pnpm lint` with the date guard, and 246 tests across 24 files.
- How the app got rendered here at all: the previous entry concluded this was impossible and that was wrong — Lux pushed back and he was right. `dockerd` does start (29.3.1, root with near-full caps); what fails is pulling images, because the registry blob CDN is blocked by the egress policy, and `*.supabase.co` is blocked too. So the stack was rebuilt from parts instead: the local Postgres with all 98 migrations replayed, a downloaded PostgREST 12.2.3 bound to it as `authenticator`, and a ~170-line Node stand-in for the Supabase edge that routes `/rest/v1` and implements the `/auth/v1` endpoints supabase-js calls, signing HS256 JWTs with the secret PostgREST verifies. One real find from that: the `auth.uid()`/`auth.role()` stubs read `request.jwt.claim.sub`, the singular GUC PostgREST dropped in v10, so every RLS policy silently saw NULL and every table read came back empty. The shim lives in the scratchpad and is not in the repository.
- Open: the demo project's data is now **stale** — it was seeded before these fixes, so it carries the double-counted cost basis, no projections, and the cliffed valuation curve. It needs `pnpm seed:demo --demo --remote` re-run, which needs `--reset` against a populated remote, and `--reset` is refused with `--remote` by design. Simplest path is to clear the demo project's tables by hand first, or to relax that one pairing deliberately. The `home-intelligence-demo` Vercel project is also still unmade; the team and API access are there, but it should point at `main`, so it waits on this PR merging.
- Ruled out: faking `VERCEL_ENV=production` so the sidebar badge would read "Producción" instead of "LOCAL" in the captures. They were taken on a local instance and the badge says so; dressing that up is a small lie in a product shot. Also ruled out putting `/cotizaciones` in the README — it renders "dolarapi no respondió tras varios reintentos" here, because this container cannot reach it, and a reader would read that as a broken feature rather than a sandbox. Also ruled out committing all 44 captures: the README set is seven, and `git status` showing the rest as untracked after a run is the expected state.
- Files that matter: scripts/seed-demo.mjs, scripts/capture-screenshots.mjs, README.md, CHANGELOG.md, docs/images/.

## 2026-09-20 — The demo schema is installed in the blog project

- Changed: the finance schema now exists in the blog's Supabase project (`fbyklapnjxhbtmwjsdnj`), applied as 13 batches of plain SQL through the management API rather than via `supabase db push`, plus `pg_cron` and the hourly reset job (`demo.reset_demo_data`, jobid 1, active).
- Why not `db push`: it refused, correctly. The blog project already holds its own 15 migrations (`add_photo_display_settings`, `add_gallery_gear`, `add_image_assets`…), which the home-intelligence repo does not know about, so the CLI saw them as foreign and offered `migration repair --status reverted` on all 15 — a command that would have marked the blog's own migrations as reverted and made its next `db push` try to re-apply them. This is a gap in the earlier collision analysis: it covered tables, functions, types, triggers and buckets, but not `supabase_migrations.schema_migrations`, which is a shared namespace. Two repos cannot both `db push` at one project. The finance schema is therefore deliberately **untracked** there, which keeps the blog's own push working.
- Verified: the end state matches a canonical local replay of all 98 migrations exactly, once the blog's own objects are subtracted — 19 tables, 72 public policies, 4 storage policies, 3 enums, 13 triggers, 22 non-extension functions, 36 categories, 9 subscription_categories, 9 settings, 1 bucket. The blog is untouched at every checkpoint: 39 of its policies, its 15 migration rows, 10 articles, 106 photos, and its admin account still the only real one in `auth.users` (the finance schema adds the system placeholder, and `handle_new_user` fires on INSERT only, so his existing account got no profile). The batches were proved equivalent to the raw migrations beforehand by applying them to a fresh local database and diffing the schema — the only difference was an artefact of my own earlier probe.
- Open: **the seed has not run**, so the demo project has the schema and the default taxonomy but no household, no demo account, and no `setup_completed`. Until Lux runs `pnpm seed:demo --demo --remote` with the service key, the app pointed at that project would land on the first-run wizard. The reset job is scheduled and harmless in the meantime: it looks up `demo@ejemplo.com`, finds nothing, and returns. Screenshots and the Vercel project both wait on the seed.
- Ruled out: running `supabase migration repair` as the CLI suggested — it would have damaged the blog's migration history to work around a problem that is better solved by not tracking ours. Also ruled out recording our 98 versions in that project's tracking table, which would have broken the blog's `db push` symmetrically.
- Known imperfection: `COMMENT ON` statements were dropped from the batches to fit the payload through, except on `invites`. Column comments are documentation, not behaviour, and the object-level comparison above is unaffected — but the demo project's schema is not byte-identical to the repo's on that one axis.
- Files that matter: supabase/demo/README.md, supabase/demo/02-reset-job.sql.


## 2026-09-20 — The demo account became a spectator, and the key went away

- Changed: the published demo account is a `viewer` rather than a `member`, which removes the need for a service-role key in the demo deployment entirely. Getting there needed one real fix: `/api/cotizaciones/crypto` constructed the admin client unconditionally at the top of its GET, and `crypto-prices-panel.tsx` fetches it on a page a viewer can see — so the key could not have been omitted. It now uses the cookie-aware client, which is enough because it only reads `custom_cryptos` and `settings_select_all` is `auth.role() = 'authenticated'`. `supabase/demo/01-restrict-demo-account.sql` became optional (a viewer already fails `can_write()`), and `seed:demo` gained a narrow `--remote` hatch for a hosted project.
- Verified: an RLS probe as each role, inside a transaction with the JWT claims actually set — the first attempt used `SET LOCAL` outside a transaction, so the settings never applied and a `can_write(): false` that proved nothing was nearly taken as proof. Redone properly: the viewer resolves `auth.uid()`, reads 9 settings and 278 transactions, and its insert is refused with "new row violates row-level security policy"; the member on the same probe gets `can_write(): true` and the insert succeeds. Then `pnpm typecheck`, `pnpm lint`, 246 tests, and a full build with `NEXT_PUBLIC_DEMO_MODE=true`.
- Open: the demo is not installed anywhere yet. Lux has given the go-ahead for that and for screenshots, which are next.
- Ruled out: keeping the member account. It buys "try it out", and the price is a service-role key sitting in a public deployment whose visitors' writes are executed with it — `lib/actions/transactions.ts:688` selects the admin client for members because RLS blocks the cross-user edits `member_permissions` permits, so that is not incidental and cannot be configured away. Also ruled out relaxing the seed's localhost guard for the remote install: `--remote` refuses a target that already has accounts and refuses `--reset` outright, so the case the guard exists for stays impossible rather than becoming a flag away.
- Files that matter: lib/demo.ts, scripts/seed-demo.mjs, app/api/cotizaciones/crypto/route.ts, supabase/demo/01-restrict-demo-account.sql, supabase/demo/02-reset-job.sql, supabase/demo/README.md.


## 2026-09-20 — A demo that cannot be vandalised into anything that matters

- Changed: demo-mode scaffolding. `lib/demo.ts` gates on `NEXT_PUBLIC_DEMO_MODE`, unset everywhere but the demo deployment. It hides the avatar control and disables auto-sync on load — a public dashboard would otherwise POST to `/api/sync/all-prices` on every stranger's visit, spending an external API's rate limit for prices nobody reads. `pnpm seed:demo --demo` creates the single published `member` account last, so `handle_new_user` cannot make it the first-user admin, and asserts it owns no seeded rows. `supabase/demo/` holds a storage policy denying that account uploads and an hourly `pg_cron` reset, both deliberately outside `supabase/migrations/`, which runs against production.
- Verified: the reset was exercised end to end on the probe database — 278 seeded transactions, a simulated visitor adding 25 spam transactions plus a junk account, subscription and category and rewriting their profile, then `demo.reset_demo_data()`, and the count returned to exactly 278 with every piece of junk gone, the profile restored and all 36 seeded categories intact. Both demo SQL files were applied to the probe first, and every column they touch was checked against the live schema. Then `pnpm typecheck`, `pnpm lint`, 246 tests, and a full `pnpm build` **twice** — once by default and once with `NEXT_PUBLIC_DEMO_MODE=true`, since that variable is inlined at build time and the demo is therefore a different build.
- Open: nothing is installed anywhere yet. The blog project is untouched; `supabase/demo/README.md` is the runbook. One step in it has no clean answer: the seed refuses non-localhost by design, so seeding a remote demo project means seeding locally and restoring, or relaxing that guard for one run. Relaxing it is the obvious shortcut and the reason the guard exists, so it is written down rather than smoothed over.
- Ruled out: omitting the service-role key from the demo deployment, which was the hardening I wanted. `lib/actions/transactions.ts:688` selects `createAdminClient()` when `profile.role === "member"`, because RLS blocks the cross-user edits `member_permissions` permits — so a member's writes, which on a demo are an anonymous visitor's writes, run with the service role. The key cannot be dropped without breaking the thing the demo exists to show. What narrows it: no table name in the codebase comes from user input (every dynamic `.from(table)` iterates a hardcoded array or a whitelist map, and `clearAllData` is admin-only on the RLS-bound client), so the app cannot be steered at another tenant's tables. The residual exposure is key leakage from the deployment, not misuse through the app. Also ruled out making the demo account a `viewer`, which would remove the write risk entirely but also the "try it out" that Lux asked for.
- Files that matter: lib/demo.ts, components/demo/demo-banner.tsx, supabase/demo/01-restrict-demo-account.sql, supabase/demo/02-reset-job.sql, supabase/demo/README.md, scripts/seed-demo.mjs, app/(dashboard)/layout.tsx, app/(dashboard)/page.tsx, components/perfil/profile-form.tsx.

## Earlier entries, one line each

Sixty-eight entries from 2026-09-14 to 2026-09-20, folded at 83 entries per the
~40 convention. Decisions and recorded failures are kept; routine detail is not.
The full text of any of these is in git history — `git log -p -- JOURNAL.md`.

### 2026-09-20 — Invite-only registration, and preparing to go public

- Invite-only registration, first-run setup wizard, and two closed holes shipped as 0.30.0. **Ruled out** a second Vercel/Supabase account to reset the free quota: the two-project cap is written per person, and abusing it risks the account that holds production.
- Applied migrations 096–098 to production, after finding the preview environment had already applied some of them. **Ruled out** editing `supabase_migrations.schema_migrations` by hand; renaming the local files achieved the same alignment without writing to the ledger.
- The app stopped sending email entirely. **Ruled out** deleting `/auth/callback` with the rest — Lux pointed out a federated (`signInWithOAuth`) flow would need it unchanged, and he was right.
- Before that: two faults in the confirmation-link flow, one in configuration and one in code. `getRedirectUrl` tested `VERCEL_PROJECT_PRODUCTION_URL` first, but that is set on *every* deployment, so previews confirmed against production. (The whole flow was removed days later; the variable it left behind was finally deleted in 0.31.1.)
- **Password recovery was rebuilt without an inbox**, then reduced again: `changePassword` requires the current password, so a forgotten one needs an admin. **Ruled out** the anonymous request queue — Lux withdrew it himself after raising the pattern.
- **1.0.0 got a definition**: it marks the split between "Lux's household instance" and "the public project", not any single behavioural change. A `feat!` marker I had written was wrong — reaching for significance rather than following the repository's own rule. The already-pushed commit still carries it; rewriting a pushed branch was not done unilaterally.
- Pending invites became visible and regenerable; revoked ones became deletable. **Ruled out** updating a row's `code_hash` in place, which would lose the record of the superseded code — archive over overwrite.
- The household name found its one job, then turned out to be **written by `completeSetup` and read nowhere**; the field was made to do what it says. **Ruled out** putting it in the header lockup, which is a deliberate two-line composition.
- The auth screens joined the design system. **Ruled out** converting sign-up to a modal for now: the same sparse content in a smaller box is still sparse.
- Stopped logging a missing session as a server error. **Ruled out** suppressing it in one module, which leaves the noise for every other path that reads the session.
- Licence, `.env.example`, and a README matched to the code. **Ruled out** adding any of it to `lib/changelog.ts`, which is shown in-app to people who use the household app.
- Secret-scan gate: gitleaks over all refs plus a blob-level pass with project-specific patterns. Zero credentials; one planning doc named a household member and was fixed.
- Docs caught up with the code — four were not merely incomplete but **wrong** (middleware that does not exist, an email confirmation that does not happen, a missing `invites` table, a password reset the app lacks). `pnpm screenshots` became a command. **Ruled out** generating the captures in the agent container: no container runtime, and faking one would have produced a picture of a lie.

### 2026-09-17 — Tri-Swiss phases 4 to 7

- Phase 7 opened on the dashboard: per-user projection settings and the `Saldo actual` hierarchy. **Ruled out** recomputing projections in the browser on toggle, which would duplicate the projection logic client-side.
- Section 03 got a real feed of upcoming milestones. **Ruled out** reusing the notification aggregator — notifications say what needs attention now, the feed says what is coming whether or not it needs anything.
- **A recorded failure, corrected in its own entry:** an earlier conclusion that the Radix hydration mismatch "does not reproduce" was too strong. It was neither fixed nor absent; the trigger is a navigation sequence in a long-lived tab and was never isolated. The earlier entry should not be trusted on this.
- The Phase 6 sweep migrated the unauthenticated surfaces. **Ruled out** trusting a regular expression to find unnamed icon buttons: an arrow function in an attribute contains `>`, which truncates a naive tag match before it reaches `aria-label`.
- The component sample at `/admin/sistema/tri-swiss` was **linked rather than removed** — a live sample on the real stack beat a screenshot while the redesign was in flight. (Superseded in 0.31.1: it shipped to every household instance and the public demo to serve development only, and moved to the Obsidian vault.)
- The sparkline was hand-rolled as accessible SVG and the icon migration retired — 90 files import Lucide and the stroke rule already produced the contract's geometry, so the swap was a large mechanical diff for no visible change.
- Colour stopped being the sole carrier of meaning across badges, tables and charts. **Ruled out** giving each of six subscription states its own non-chromatic treatment, which spends the system's limited signals on a small feature.
- The narrow transaction row became a structured record. **Ruled out** continuing to trim columns: six columns cannot fit 375px, and dropping the type label would have removed the income/expense distinction colour must not carry alone.
- The table's responsive basis moved from the viewport to **its own container** (`@container`). **Ruled out** raising the breakpoint from `xl` to `2xl`, which moves the threshold without fixing the cause — the sidebar takes ~300px, so a viewport-keyed breakpoint reveals columns exactly where they stop fitting.
- The transaction query became tiered (free-text search, period, a disclosure panel, removable chips). **Ruled out** filtering on the client, which breaks URL-as-source-of-truth for filters.
- The transaction list grouped by day with a real end-of-day balance. **Ruled out** summing the visible rows, which would contradict the account's real balance under any filter.
- A date-only value was shifting a day in the display formatter. **Ruled out** formatting at each call site, which leaves the same trap for the next caller.
- Phase 4 page composition ran across the route families; settings, administration and quotation interiors were squared. **Ruled out** patching a call site to hide a Server Component importing a client module — the import was the defect.

### 2026-09-15 — Tri-Swiss foundation, shell and primitives

- The integral Tri-Swiss redesign plan replaced the stale Duotone Swiss notes. **Ruled out** separate redesign PRs and a parallel legacy theme: both preserve visual collisions.
- Tokens and typography landed, then were refined twice from preview feedback. **Ruled out** reverting `font-serif` to Space Mono, which would hide role misuse again.
- Dark border contrast was separated **by information density** — ~30% for repeated rows, 50% for cards, 60% for table headers — after two failed global reductions. **Ruled out** a third global token reduction as repeating the same failed approach.
- The responsive application shell shipped as one composition. **Ruled out** changing page composition or primitives in the same phase, which would blur the checkpoint.
- Shared primitives were aligned over three passes, the last closing gaps a re-audit found: seven dialogs outside the checkpoint routes still omitted `DialogDescription`. **Ruled out** treating a browser pass over three routes as proof that every primitive was aligned.
- Transaction-type badges were kept solid in dark mode. **Ruled out** changing every badge helper from one screenshot.
- The login identity shipped as 0.28.0: an editorial split, a compact theme selector, and the version in its metadata. **Ruled out** a login-specific theme implementation that would duplicate localStorage and root-class behaviour.
- The site backdrop was lifted, extended site-wide, and raised again after review. **Ruled out** regenerating the artwork — the loss was in presentation-layer opacity, not the source image. Four background-generation entries preceded it; the built-in generator returned 1672×941 despite a 4K prompt, so the saved assets are upscaled remasters rather than native 4K.

### 2026-09-14 to 2026-09-15 — Agent instructions and project review

- The agent instruction files were initialized, then given a parity contract and language scope. **Ruled out** a pointer-only architecture reference, on the grounds it would not give standalone guidance. (That reasoning still holds in 0.31.1, where the duplication was made mechanical rather than removed — `scripts/validate-agent-parity.mjs`.)
- A project state review recorded that TD-001, soft-delete profiles, is deliberately deferred rather than an oversight.

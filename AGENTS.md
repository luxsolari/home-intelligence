# Home Intelligence — agent entry point

This public repository holds the application and deployable SQL. For work in
Lux's local workspace, **read the private project references first**. Find the
Obsidian `Personal/` vault by platform, then open
`04-Programming-craft/Home-Intelligence/` inside it:

- macOS: `~/Documents/Obsidian/Personal/` (verified).
- Linux: `~/iCloud/Documents/Obsidian/Personal/` (verified on Lux's Linux
  machine; check the current machine).
- Windows: try `%USERPROFILE%\iCloudDrive\iCloud~md~obsidian\Personal\`,
  but this older path is unverified. Locate the `Personal/` folder containing
  `.obsidian/` if it is absent.

Verify that the project folder contains `Engineering/Agent-Working-Agreement.md`
and `History/JOURNAL.md`. Read those plus `Engineering/Architecture.md`
for the request-flow diagram and feature map, then the guide for the area being
changed. The vault also holds the technical changelog and operating procedures. If it
is unavailable, inspect source, tests, and migrations rather than inventing
its contents. Shipped code and applied database state take precedence over a
stale note.

Inspect `git status` before editing and preserve existing changes. This is
the only agent entry point; do not create a copied `CLAUDE.md`.
Developer-facing prose is English: docs, comments, tests, scripts, SQL comments,
the technical changelog, and the private journal. Keep Spanish for app terms,
route names, and other identifiers that describe the product. User-facing UI,
validation and error messages, and the in-app changelog stay in Rioplatense
Spanish. Do not translate persisted values or schema identifiers. Use the
user's language in conversation.
Explain consequential decisions and report what was actually verified; do
not certify your own output. An implementation request authorizes editing.
State a plan before changes spanning more than three files or the schema.
Keep code comments brief and factual: state non-obvious rules or failure modes;
put history in the private journal. Do not narrate what the code plainly does.

## Code map and invariants

- `app/` holds Next.js URLs, layouts, and HTTP route handlers.
  `features/<domain>/` owns that function's UI, server operations, and focused
  rules/tests. `components/` and `lib/` retain shared shell, UI primitives,
  money/date/permission rules, and Supabase clients. The folder is ownership,
  not authorization: every action and route still checks access, and RLS remains
  authoritative. `supabase/migrations/` holds the consolidated schema and later
  SQL. Server Components are the default; keep client boundaries for browser
  state and events. Do not rewrite an applied migration.
- Household-wide and per-member feature access are **planned, not shipped**.
  The feature folder move does not grant or deny access. Any later gate must
  cover navigation, routes, server operations, HTTP endpoints, and jobs while
  preserving RLS and existing resource permissions; see the private architecture
  guide for dependencies and open decisions.
- `proxy.ts` refreshes session cookies. The dashboard and admin layouts enforce
  access. Keep authorization checks in Server Actions and mutating HTTP routes.
- Use the cookie-aware `lib/supabase/server.ts` client by default. The admin
  client bypasses RLS and stays server-side for Auth/admin or authorized
  cross-user work. Validate inputs and check roles or ownership before writes.
  Members use the effective permission grant or an approval request; viewers
  are read-only. Respect the `all`/`mine` data scope.
- **The household project takes regular Supabase migrations.** Add the file
  under `supabase/migrations/`, run `supabase db push --dry-run`, then
  `supabase db push` from the linked CLI, and confirm with
  `supabase migration list`. Ship app code first when a migration depends on it.
- **The demo and photography blog share one Supabase project.** Review changes
  to either app's schema, Auth, Storage, RLS, functions, triggers, and API.
  Never run this repository's `supabase db push` there or add its versions to
  the blog migration ledger. Apply reviewed SQL out of band. The demo
  deployment must not have a service-role key.
- Preserve ARS, USD Oficial, and USD Cripto distinctions and investment
  reconciliation. `transaction_date` is `YYYY-MM-DD`; never parse it with
  `new Date("YYYY-MM-DD")`. Use `lib/date-utils.ts` and the configured IANA zone.
  Derive server-side today/month/year in that zone, not the runtime's.

## Verification and delivery

`package.json` defines commands. After TS/TSX edits run `pnpm typecheck`;
`pnpm lint` does **not** check types. Run focused tests for changed behavior,
`pnpm lint` for code changes, and a build when integration risk warrants it.
Use `pnpm lint:dates` for date work. Documentation-only edits need content,
link, and diff checks. Do not print or commit environment secrets.

`develop` receives reviewed PRs; `main` publishes both deployments. Before
each PR align the `package.json` version and `APP_VERSION` plus a new public
entry in `lib/changelog.ts`; in Lux's workspace, update the private
vault's `History/CHANGELOG.md` with the same version and date. Reserve
`1.0.0` for the household/public-project separation. In Lux's workspace,
after each repository task prepend an **English** entry to the vault's
`History/JOURNAL.md` with changes, verification, open work, rejected options,
and relevant files. Do not restore
root `JOURNAL.md` or `CHANGELOG.md`. Do not commit, push, merge, or deploy unless
the task authorizes it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

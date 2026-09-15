# Journal

## 2026-09-15 — Refresh project status

- Changed: saved the repository-scoped Three Axes baseline (`mastery: low`, `consequence: low`, `intent: output`) and recorded this status review; no application code changed.
- Verified: inspected the working tree and recent history, package/in-app version, developer changelog, current journal, and tracked technical debt. Local `main` matches `origin/main` at `62b7ac6`; version remains `0.26.3`.
- Open: production deployment health and pending migration state were not checked. Application tests and the production build were not run because this change only adds agent configuration and its work log.
- Ruled out: no active feature implementation is indicated by the repository record; the project remains in maintenance mode. TD-001 (soft-delete profiles) is deliberately deferred until its documented trigger conditions apply.
- Files that matter: .three-axes.json, JOURNAL.md, package.json, CHANGELOG.md, docs/TECHNICAL_DEBT.md.

## 2026-09-15 — Prepare instruction changes for publication

- Changed: grouped the synchronized agent instructions, companion-file tracking fix, and work log for the authorized commit and push to main.
- Verified: reviewed the four-file diff scope, confirmed exact instruction-body parity, and passed staged and unstaged whitespace checks.
- Open: push confirmation is pending at entry creation; application tests were not run for these documentation and Git configuration changes.
- Ruled out: an application version bump is unnecessary for this documentation commit; no PR or application release was requested.
- Files that matter: .gitignore, AGENTS.md, CLAUDE.md, JOURNAL.md.

## 2026-09-15 — Track the companion agent instructions

- Changed: removed the AGENTS.md ignore rule and its obsolete comment; added the companion instructions to the Git index with the ignore-rule change so they can ship with the repository.
- Verified: checked Git index membership, absence of an effective ignore rule, exact instruction-body parity with CLAUDE.md, and staged/unstaged whitespace checks.
- Open: these changes are not committed or pushed; fresh remote checkouts receive the companion file only after publication. Application tests were not run for this documentation and Git configuration change.
- Ruled out: a locally provisioned parity contract would not satisfy the intended standalone instructions in fresh checkouts.
- Files that matter: .gitignore, AGENTS.md, CLAUDE.md, JOURNAL.md.

## 2026-09-14 — Align agent guidance and language scope

- Changed: clarified that Spanish applies to application user-facing components and texts, while conversation follows Lux's English/Spanish switches. Both agent instruction files now contain the same working rules and full architecture guidance, with an explicit requirement to keep their bodies synchronized. Updated the comment-language rule and root documentation exceptions to match.
- Verified: compared the two instruction bodies for exact equality; checked that the existing detailed project structure and architecture sections were retained; checked all three edited files for trailing whitespace and conflict markers.
- Open: application tests and build were not run for documentation-only edits. AGENTS.md remains excluded by the existing Git ignore rule.
- Ruled out: a pointer-only architecture reference would not provide equivalent standalone guidance; no application code or Git ignore rules changed.
- Files that matter: AGENTS.md, CLAUDE.md, JOURNAL.md.

## 2026-09-14 — Initialize agent instructions

- Changed: added AGENTS.md with Sage working rules, repository navigation, implementation constraints, verification commands, and journal requirements.
- Verified: cross-checked commands and test discovery against package.json and vitest.config.ts, and guidance against CLAUDE.md, the date contract, and the existing journal; checked the documentation diff for whitespace errors.
- Open: application tests and build were not run for this documentation-only change; deployment and migration state remain unverified.
- Ruled out: application changes and a README rewrite are outside this initialization request; retained the existing journal history.
- Files that matter: AGENTS.md, JOURNAL.md, CLAUDE.md, package.json, vitest.config.ts, docs/14-date-handling-contract.md.

## 2026-09-14 — Project state review

- Changed: added this required work log; no application code changed.
- Verified: inspected local main at c8cd058 (package version 0.26.3), changelog, routes, technical debt, and the vault's ACTIVE-NOW.md. Working tree was clean and matched the locally cached origin/main. TypeScript passed with --noEmit --incremental false; ESLint and date-contract validation passed.
- Current direction: the vault records feature-complete, maintenance-only status. Recent commits address dual-investment valuation, auth token nulls, local setup, clean installs, and lint traversal.
- Open: production deployment health and application of the latest migration were not verified; unit tests and a production build were not run. The changelog records Railway deployment trouble as of September 7; present status is unknown. README version/context is stale.
- Ruled out: the August projection-settings save review is not an outstanding implementation gap: save/reset now use the bulk action and inspect failure results, with tests present. No feature expansion inferred from old planning documents.
- Files that matter: package.json, CHANGELOG.md, docs/TECHNICAL_DEBT.md, components/configuracion/settings-projections.tsx, lib/actions/settings.test.ts, supabase/migrations/20260907000001_fix_auth_user_null_tokens.sql.

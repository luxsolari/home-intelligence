# Journal

## 2026-09-17 — Close the redesign checkpoint and prepare the release

- Changed: completed the release metadata, which had stopped at Phase 5 while the work continued through Phase 7. The in-app changelog gained the upcoming-milestones feed, the per-user projection controls, the dashboard card rework, the move away from colour as a sole carrier of meaning, and the icon-button accessibility fix; `CHANGELOG.md` gained the same in developer terms plus the four defects closed along the way. `APP_VERSION` and `package.json` both remain at `0.29.0`, which is the version this branch has carried since the redesign opened, so no bump was due.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 238 tests across 25 files and a full `pnpm build` over every route passed. The branch is level with its remote and the preview deployed the exact head commit with both Vercel checks green.
- Open: this closes the redesign for merge; Checkpoint 7 against real data is Lux's, on production rather than preview now. Two items travel with it: the Radix hydration mismatch, which is real, dev-only and not isolated, and the dual-investment row of the milestones feed, whose code path is shared with the other three kinds but which has never rendered, because no open contract existed to seed.
- Ruled out: bumping the version for the merge. `0.29.0` was set when the redesign branch opened and every phase since has been part of that same unreleased version, so a bump now would imply a second release that never happened.
- Files that matter: lib/changelog.ts, CHANGELOG.md, JOURNAL.md, PR #118.

## 2026-09-17 — Give section 03 a real feed of what is coming

- Changed: `Balance del mes` gained the previous month's net beneath its figure, with the difference and its direction, so the month has a baseline the way `Saldo actual` has the previous close; its label reads "Neto agosto" rather than "Agosto", because the card beside it says "Cierre agosto" and those are different quantities that coincide when there is only one month of history. Section 03 replaced the lone Veraz card with `UpcomingMilestones`, fed by a new `getUpcomingMilestones` action over the pure `lib/upcoming-milestones.ts`: subscription renewals, programmed transactions, dual-investment settlements and the Veraz check in one date-ordered list, with the accounts list still above it. Removing the Veraz card left a block of date arithmetic and seven date imports in the dashboard with no remaining caller; those went too.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 238 tests across 25 files, `git diff --check` and a full `pnpm build` passed. Fifteen new tests cover the ordering, the window and the proximity buckets, including that the window is applied before the limit so a distant hito cannot displace a near one, that overdue items are kept, and that the sort is stable regardless of input order. Against seeded data covering three of the four kinds the feed listed Netflix at 20 sep, the programmed rent at 24 sep, the Veraz check at 27 sep and Adobe at 29 sep, in order and with amounts. Checked in light and dark, at desktop and 375 px, where the page reported no overflow and nothing clipped.
- Open: the earlier conclusion that the Radix hydration mismatch "does not reproduce" was too strong and is corrected below. Checkpoint 7 is a review against real data.
- Ruled out: reusing the notification aggregator for this feed. The two answer different questions — notifications say what needs attention now, the feed says what is coming whether or not it needs anything — so a renewal forty days out belongs in one and not the other.
- Files that matter: lib/upcoming-milestones.ts, lib/upcoming-milestones.test.ts, lib/actions/upcoming-milestones.ts, components/dashboard/upcoming-milestones.tsx, components/dashboard/kpi-cards.tsx, app/(dashboard)/page.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Correct the hydration-mismatch conclusion

- Changed: nothing in the application. This entry corrects the record. The earlier entry reported that the Radix `useId` mismatch "does not reproduce"; that was too strong. It fired again today in a tab created fresh during this session, on the dashboard, after navigating within that tab.
- Verified: the measurement that produced the earlier conclusion cannot detect this defect. It compared the ids in `fetch(location.href)` against the hydrated DOM, but that fetch triggers a **new** server render rather than returning the html that actually hydrated, so it compares the client against a render it never saw. Two consecutive fetches return identical ids, so the server is deterministic and that is not the cause. What holds up: a fresh tab loading a page once produces no warning, and the warning's id pair has been byte-identical every time it appeared, which is why it repeatedly looked like one stale console entry.
- Open: the trigger is a navigation sequence inside a long-lived tab rather than a plain load, and it is not yet isolated. Detecting it properly needs the originally delivered html — from the network panel or a `curl` with the session cookie — not a re-render.
- Ruled out: claiming either that it is fixed or that it never happened. Both readings are contradicted by the evidence, and the earlier entry should not be trusted on this point.
- Files that matter: JOURNAL.md.

## 2026-09-17 — Open Phase 7: per-user projection settings and the Saldo actual hierarchy

- Changed: opened Phase 7 on the dashboard after reviewing it against Lux's real data, which no earlier phase had. The projection chips stopped being a read-out of the configuration and became controls: the model cycles through its three options and the two inclusion chips toggle, each writing through `upsertSetting`, which stores against `user_settings` and revalidates. The dashboard now reads those keys with `getSetting` instead of `getGlobalSetting`, so a personal preference resolves ahead of the household value without any migration — the administration tab keeps setting the default and its copy now says so. `Saldo actual` promotes the previous month's close to a real figure and gives the two USD balances labels and weight instead of ten-pixel rows, and drops its `Mes actual` line.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 223 tests, `git diff --check` and a full `pnpm build` passed. Against seeded data, toggling `+TRANSF` flipped the chip to `SIN TRANSF` and the server re-rendered; the database then showed `projection_include_transfers = false` under `user_settings` for that account while `settings` still held `true`, which is the intended split between a personal override and the household default. The reworked card was read at 800 px and 1440 px in dark mode.
- Open: `Balance del mes` is still sparse and is the next piece of the card rework, and section 03 still shows only the Veraz reminder where the milestones feed belongs. Checkpoint 7 is a review against real data.
- Ruled out: recomputing the projection in the browser on toggle, which would have meant passing the raw month inputs into the card and duplicating the projection maths that already run on the server; persisting the preference and letting the page revalidate reuses what exists and is what "per-user setting" actually asks for. Also ruled out writing the household value from the dashboard chip, which would change other members' views from a control that does not look like it would.
- Files that matter: components/dashboard/projection-card.tsx, components/dashboard/saldo-actual-card.tsx, components/dashboard/kpi-cards.tsx, app/(dashboard)/page.tsx, components/configuracion/settings-projections.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Link the component sample instead of removing it

- Changed: `/admin/sistema/tri-swiss` is now reachable as **Diseño** in the administration navigation, which is what the contract asked for before it could stay. The page dropped its own `main` wrapper and page-level heading, because the administration layout already supplies both, and its copy no longer describes itself as a muestra to review before redesigning — it is a living reference for adding or reviewing a component. The navigation now resolves its active entry by longest match: `/admin/sistema` is a prefix of the sample's path, so a plain `startsWith` lit both entries at once.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 223 tests, `git diff --check` and a full `pnpm build` passed. In the browser the sample sits inside the administration shell without a duplicated header, and the navigation marks only Diseño on the sample and only Sistema on `/admin/sistema`. Checked at desktop dark and at 375 px light.
- Open: Checkpoint 6 is Lux's preview review across themes and widths, which closes the redesign. Nothing else in Phase 6 remains.
- Ruled out: removing the sample, which was the contract's default. It renders every token, type role and control state on the real stack, which is worth more than a screenshot when a component changes; the reason to remove it was that nothing linked to it, and linking it answers that directly.
- Files that matter: components/admin/admin-nav.tsx, app/(dashboard)/admin/sistema/tri-swiss/page.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Run the Phase 6 sweep and migrate the unauthenticated surfaces

- Changed: swept every rule the phase lists. Shadows, stock radii, raw colour classes, `font-serif` misuse and English interface copy all report zero across `app` and `components`, the deliberate component sample aside. Migrated the two unauthenticated surfaces no earlier phase owned: `/auth/sign-up-success` lost its circular medallion and rounded panels, and `/about` lost the rounded mark. Gave the destructive delete in user management an accessible name that says who it deletes, and added `aria-pressed` to the two subscription view toggles so their state is exposed rather than only coloured. Confirmed the governed turquoise is still non-semantic: one decorative rule inside `aria-hidden`, and the subscription chart's secondary series.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 223 tests and `git diff --check` passed. A scan that parses JSX tags properly reports every icon-only button carrying an accessible name. The empty states on accounts, assets and subscriptions were checked in the browser and read consistently — indexed sections, zeroed plates, bordered message panels — as did both migrated unauthenticated routes.
- Open: `/admin/sistema/tri-swiss` is the last item and is a decision rather than a defect: it ships unlinked, so it is either worth linking from the administration area as a living sample or worth removing. Checkpoint 6 itself is Lux's preview review across themes and widths.
- Ruled out: trusting a regular expression to find unnamed icon buttons. An arrow function inside an attribute contains `>`, which truncates a naive tag match before it reaches the `aria-label`; that produced eleven false positives against one real gap, and two of the "fixes" collided with labels that already existed and had to be reverted. The corrected scan parses the tag with brace and quote awareness.
- Files that matter: components/admin/users-management.tsx, components/suscripciones/subscriptions-list.tsx, app/auth/sign-up-success/sign-up-success-content.tsx, app/about/page.tsx, components/layout/notifications-popover.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Hand-roll the sparkline and retire the icon migration

- Changed: the sparkline no longer uses Recharts. It is a polyline with no axes, interaction or legend, so by the contract's own wording it never earned a library; it is now an SVG that stretches through its `viewBox` and keeps a uniform stroke through `vector-effect`, with the geometry extracted to `lib/sparkline-geometry.ts` so it can be tested where the project keeps its tests. Segments are straight on purpose: the previous monotone curve invented values between two real measurements. The valuation and subscription-projection charts stay on Recharts, because both have axes, tooltips and range or reference controls and do earn it. Separately, `geist-icons` was retired from the contract, which now names Lucide as the icon library — 90 files import it and the `svg.lucide` stroke rule already produces the 1.5px square-cap miter geometry the contract asks for, so the swap was a very large mechanical diff for no visible change.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 223 tests across 22 files, `git diff --check` and a full `pnpm build` over every route passed. Twelve new tests cover the geometry: the spread across the viewBox, the inverted vertical axis, the padding, a flat series centring instead of degenerating, proportional placement of intermediate values, negative values, a single point without dividing by zero, and the empty series. In the browser `/cotizaciones` rendered twelve sparklines with `role="img"` and summaries such as "Serie de 30 valores en alza, +1.32%. Desde 1.515 hasta 1.535", and reported no Recharts wrapper left on the page.
- Open: Checkpoint 5 is a preview review, which Lux asked for rather than having work continue on top. Recharts still ships for the two remaining charts, so this removed a consumer rather than the dependency. The Radix `useId` hydration mismatch is still open and unrelated.
- Ruled out: replacing all three charts, which would have needed verified replacements for tooltips, responsive sizing, stacked bars and reference lines before the dependency could go, at real regression risk for no visible gain. Also ruled out keeping Recharts for the sparkline: its output gave a screen reader nothing, and the accessible label is the actual reason to hand-roll this one.
- Files that matter: components/ui/sparkline-chart.tsx, lib/sparkline-geometry.ts, lib/sparkline-geometry.test.ts, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Take colour out of the meanings it was carrying alone

- Changed: started Phase 5 by splitting the badge families in two. Taxonomy badges — account type, asset type — lost their hues, because the label already says "Cuenta Bancaria" or "CEDEAR" and the colour added nothing a reader used. Severity badges moved onto one four-step scale in `getSeverityBadgeStyle`: neutral at rest, ink fill for success, a dashed ink outline for a warning, a destructive fill for danger. Lux chose the dashed warning over spending red on it, and chose to treat only `en_prueba` as a warning among the subscription states that are not simply good or bad. The annual balance table's expense section was neutralised to match the income section beside it, which had always been neutral, with the distinction left to the `expense` token and `text-destructive` kept for going over budget. The violet on unconfirmed projections and on the confirm button went, in both cases redundant with a label that already said it. The chart tooltip geometry held back from Phase 3 is migrated, and `getAssetTypeBadgeStyle` was deleted: nothing but its own tests referenced it, and its `stocks`/`savings`/`other` keys did not even match the `AssetType` union.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 211 tests, `git diff --check` and a full `pnpm build` over every route passed. `lib/utils.ts` went from seventeen raw colours to zero, and the eight sites the audit listed under colour-that-carries-meaning are all at zero; a repository sweep now reports no shadow anywhere in `app` or `components`. Against seeded data covering every state, the subscription list showed one red badge, one dashed badge and the rest quiet, in both themes.
- Open: the accessible-SVG replacement for Recharts is the remaining Phase 5 item, and the contract says it only goes once every current behaviour has a verified replacement. A Radix `useId` hydration mismatch appears in the dev overlay on several routes — server and client generate different ids for dropdown, sheet, popover and tab triggers. It predates this work and no styling change can cause it, but it is worth closing separately. The colour-that-is-data group is untouched by design: avatar hues, coin brand colours and stored per-record colours all survive.
- Ruled out: giving each of the six subscription states its own non-chromatic treatment, which spends the system's limited signals on a small feature and asks the reader to learn a vocabulary. Also ruled out keeping amber for warnings, since it has no Tri-Swiss equivalent, and using red one step quieter, which would have weakened red's meaning everywhere else.
- Files that matter: lib/utils.ts, lib/utils.test.ts, components/activos/constants.ts, components/balance/annual-balance-table.tsx, components/configuracion/settings-data.tsx, components/proyecciones/projected-kpi-cards.tsx, components/transactions/transaction-form.tsx, components/suscripciones/subscription-projection-chart.tsx, components/activos/valuation-chart.tsx, components/ui/chart.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Stop logging a missing session as a server error

- Changed: `logServerError` now discards the errors that only mean there is no valid session — `AuthSessionMissingError`, which Supabase returns for an anonymous visitor, and `refresh_token_not_found`, which appears when a cookie has gone stale. The application already does the right thing in both cases and sends the visitor to the login page, so neither is a fault. The discard sits beside `isDynamicServerUsageError`, which already solved the same problem for a different non-error.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 208 tests and `git diff --check` passed. Seven new tests pin the distinction: the anonymous visit and the stale cookie stay quiet, dynamic server usage stays quiet as before, and a rate limit or invalid credentials still log, because those are signal.
- Open: the error groups already accumulated in Vercel do not clear themselves; the dashboard tidies as they stop gaining occurrences. The noise dated from 17 June and was not introduced by this redesign — it surfaced while checking the state of the preview environment before starting Phase 5.
- Ruled out: suppressing it only in `lib/actions/profiles.ts`, which leaves the same noise for every other path that reads the session, and silencing authentication errors wholesale, which would have hidden the rate limit that is worth seeing.
- Files that matter: lib/server-error-utils.ts, lib/server-error-utils.test.ts, JOURNAL.md, PR #118.

## 2026-09-17 — Turn the narrow transaction row into a structured record

- Changed: below `@2xl` the transaction table stops being a table. The table, its body and each row drop the column model, the header is hidden, and the cells are placed on a three-column grid: time and description on the first line, then type, category and the amount on the second. The description spans the width of the first line, because sharing a track with an eight-figure amount had cut it to three characters. The row menu gives up its place, since tapping the record already opens the detail dialog that offers the same actions. Lux approved the reworked header eyebrows and the density pass in the same round.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 201 tests, `git diff --check` and a full `pnpm build` passed. At 375px every amount now sits inside the viewport, the table measures exactly its container and no longer scrolls sideways at all, and nothing is clipped outside a scroll container; the 129-character description and the 4.875.000,55 amount both render without collision. At 1440 the table still reports `display: table` with its header and eight columns and no scroll, so the record layout is confined to narrow containers.
- Open: when the amount is at its widest the category badge is squeezed to a few characters. It degrades rather than breaks — ordinary amounts leave the category legible and the detail dialog carries the full record — but a third line for the record would remove the squeeze if it ever grates. The verification data was seeded and then removed again.
- Ruled out: keeping the table and continuing to trim columns, which has a floor — six columns cannot fit 375px, and the levers left were bad trades, since dropping the type label would leave the income and expense distinction to colour alone. Also ruled out switching layouts from a measured width in JavaScript, which would have rendered the wrong layout on the server and flashed after hydration; the container query decides it in CSS instead.
- Files that matter: components/transactions/transactions-table.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Review populated-data density and fix the table's responsive basis

- Changed: seeded 277 transactions across fourteen months, six accounts covering every account type, six assets and five subscriptions, plus deliberate edge cases — a 129-character description, a single-peso amount and an eight-figure income — then swept the Phase 4 routes at 375, 1440 and 1920. Three defects followed. The transaction table's secondary columns keyed their breakpoint off the viewport while the sidebar takes close to 300px of it, so at 1440 the table asked for 1264px inside a 1071px container and scrolled; the wrapper is now an `@container` and the columns use `@`-variants, which makes them appear only when the space is actually there. The day heading carried a filled background that gave it the same weight as a data row, which with 175 headings against 181 rows nearly doubled the list; it is now a rule. Category and author now drop out below `@2xl`, and the description narrows, so a phone leads with date, description, type and amount.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 201 tests, `git diff --check` and a full `pnpm build` passed. Measured at three widths: 1920 shows all eleven columns at 1551px inside a 1551px container, 1440 shows eight at 1071 inside 1071, and 375 shows six — each without horizontal scroll except the phone. The long description truncates to an ellipsis while the row holds its height, and the full text stays reachable through the detail modal. `/balances`, `/suscripciones`, `/cuentas`, `/activos` and the dashboard reported no page-level overflow and nothing clipped outside a scroll container at volume; the two twelve-month grids scroll inside their own wrappers, which the contract allows for data-heavy routes.
- Open: at 375px the amount still sits about 175px beyond the fold. Six columns cannot fit a phone, and the remaining levers are bad trades — dropping the type label would leave the income/expense distinction to colour alone, which the contract forbids. The contract's other sanctioned answer is a structured record per transaction instead of a table row on narrow widths; that is a real piece of design work and is Lux's call, not a class change. The data behind this pass was fabricated and has been removed: it exercised volume and shape faithfully, which is what density needs, but it says nothing about whether the application reads well with Lux's actual finances in it.
- Ruled out: raising the viewport breakpoint from `xl` to `2xl`, which would have moved the threshold without fixing the cause — the available width is the container's, and any viewport-based guess breaks again whenever the shell changes. Also ruled out hiding the checkbox and row-action columns on narrow widths, which buys 72px and still does not fit, at the cost of the affordances.
- Files that matter: components/transactions/transactions-table.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Close the Phase 3 copy gap, schedule the colour cluster, and clear Phase 4

- Changed: an audit across phases 1–4 turned up gaps in three places. Phase 3 still shipped English in shared primitives — `pagination`, `carousel`, `breadcrumb`, `spinner`, and `sidebar` carried English visible and screen-reader copy, all now Spanish, which closes the contract's requirement that accessibility copy is Spanish too. Phase 4 was missing the indexed section hierarchy on `/activos/[id]`, the one route family that never got it; its four sections now carry indices computed at render so the conditional dual-investments block does not leave a hole in the numbering. `ACCOUNT_TYPE_LABELS` moved to `lib/account-labels.ts` and gained its missing `investment` entry. Finally, the header eyebrows were rewritten: seven of thirteen repeated their own page title verbatim, and three first drafts collided with the page's first section heading instead.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 201 tests, `git diff --check`, and a full `pnpm build` across every route passed. Against temporary seeded data, `/cuentas/[id]` rendered `Cuenta Bancaria` where it previously printed the raw `bank`, its balance reconciled at 405.900 from 500.000 less two expenses, and `/activos/[id]` reported `01 — Resumen`, `02 — Posiciones (3)`, `03 — Historial`, the last correctly taking 03 rather than 04 with no active duals. The reworked eyebrows were checked against both the page title and the first section heading on every route.
- Open: populated-data density is the only Checkpoint 4 item left and still cannot be judged honestly, because every pass so far ran on fabricated rows that were then deleted. The chosen eyebrow words are a taste call Lux should confirm — `Panorama`, `Resultados`, `Liquidez`, `Inversiones`, `Aprobaciones`, `Personal`, and `Control` are new, while `Movimientos`, `Planificación`, `Servicios`, `Mercado`, and `Preferencias` were already in place and read well.
- Ruled out: leaving the account label map in the client module and patching the call site, which would have hidden the actual defect — a Server Component importing from a `"use client"` module receives a client reference rather than the object, so the lookup returned undefined and the `?? account.type` fallback quietly exposed the database value. Typing the map as `Record<AccountType, string>` now makes a missing label a compile error rather than a silent raw string.
- Files that matter: components/ui/, lib/account-labels.ts, components/cuentas/, app/(dashboard)/cuentas/[id]/page.tsx, components/activos/cartera-detail-client.tsx, components/layout/header.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Stop date-only values shifting a day in the display formatter

- Changed: `formatDateTimeInTZ` now returns the date alone when handed a `YYYY-MM-DD` string instead of parsing it as UTC midnight, which rendered it on the previous day in Buenos Aires and attached a fabricated 21:00. This fixes every caller at once — the transaction table, the details modal, and the dashboard's recent and top transaction lists all fall back to `transaction_date` when `transaction_occurred_at` is null. Replaced the details modal's hand-rolled parse with `parseFlexibleDateTime`, whose date-only branch anchors to local noon; its previous `Number.isNaN` guard was dead code, because `new Date("YYYY-MM-DD")` is valid rather than NaN, so the intended fallback never ran and the early-registration comparison was three hours off.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 201 tests across 20 files, and `git diff --check` passed. Four new tests pin the behaviour: a date-only value keeps its own day, carries no `HH:mm`, honours `includeYear`, and a real timestamp still converts — `2026-09-16T01:30Z` renders as `15 sep 2026 22:30`, so the timezone conversion that is the function's purpose is untouched.
- Open: the defect was found because seeded rows carried no `transaction_occurred_at` and their rows disagreed with the day heading above them. Rows written through the form always set it, so no production row is known to have been displaying wrongly; the fix closes the latent case rather than a reported one.
- Ruled out: formatting at each call site, which would have left the same trap for the next caller and required threading both fields through the flattened dashboard shapes that deliberately collapse them into one `date`.
- Files that matter: lib/date-utils.ts, lib/date-utils.test.ts, components/transactions/transaction-details-modal.tsx, docs/14-date-handling-contract.md, JOURNAL.md, PR #118.

## 2026-09-17 — Group the transaction list by day with a real end-of-day balance

- Changed: the transaction list now groups by day, and each day heading carries the closing balance of the accounts in scope. `calculateDayEndBalances` walks the dates in ascending order against all transactions up to each one, and the per-transaction logic it shares with `calculateAccountBalances` was factored into `applyTransactionToBalances` so the live balance and the daily one cannot drift. The new `getDayEndBalances` action scopes to the filtered account, or to every non-legacy balance-impacting account when none is filtered. The heading pins to the left of the horizontally scrolling table and stacks its figures below the date under `sm`, so neither currency is pushed out of view. Also swept the tablet and notebook band that Checkpoint 4 still had open.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 197 tests across 20 files, a full `pnpm build` over every route, and `git diff --check` passed. Nine new unit tests cover the day-end calculation: carry-over into a day without movements, a date before any movement, currency separation, order independence, the account opening-date perimeter, the ignored opening reconciliation, and a pseudotransfer leaving the combined total unmoved. Against temporary seeded data the dividers reproduced the arithmetic exactly — 500.000 initial plus a 900.000 salary rolling down to 1.140.300 across four days — the USD column fell 1.200 to 1.000 on the day of its only USD expense, filtering to the USD account left only the USD figure, and filtering additionally by category kept the same true 1.248.700 balance while showing a single row. Checked in both themes at desktop, 375 px, and across six route families at 768 px and 1024 px, where no page-level overflow appeared and the masthead held its 112 px grid.
- Open: populated-data density is still unjudged — the seeded rows were removed again, so the only verification of density came from fabricated data. Account and asset detail states remain the last open Checkpoint 4 item. `formatDateTimeInTZ` is called on `transaction_date` when `transaction_occurred_at` is null, which renders such a row on the previous day in Buenos Aires and would disagree with its own day heading; every row written through the form carries `transaction_occurred_at`, so this only surfaces on rows inserted directly, but it is a latent off-by-one worth closing.
- Ruled out: summing the visible rows per day, which would not be a saldo and would contradict the account's real balance under any category or type filter; and converting USD into ARS for a single figure, which would invent a rate per day. Both were put to Lux, who chose the true running balance and the per-currency presentation the dashboard already uses. Hiding the balance when a distorting filter is active was also offered and declined.
- Files that matter: lib/account-balance-utils.ts, lib/account-balance-utils.test.ts, lib/actions/accounts.ts, components/transactions/transactions-table.tsx, app/(dashboard)/transacciones/page.tsx, lib/changelog.ts, CHANGELOG.md, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Rework the transaction query and close the Checkpoint 4 flags

- Changed: rebuilt the transaction filters as a tiered query. Free-text search now leads the bar, period follows, and the five detail filters moved into a labelled disclosure panel whose button reports how many are applied; a summary line states the record count and renders one removable chip per active filter. Search is a `q` URL parameter resolved server-side in `getTransactions`: each term must appear in some field (AND between terms, OR between fields) across description, notes, `debt_name`, and — by resolving names to ids first — category, account and person. Also closed the three flagged items: the `/admin/permisos` rows now share one grid template so their columns align across rows and the select value stops truncating; settings and admin subsection headings took the Tri-Swiss mono roles, with a new `tri-subheading` utility for headings inside a surface that already carries a border; and the rate-series identity hues, the crypto brand medallions, and the directional green/red sparklines were replaced with ink, leaving colour only on the semantic change badges.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, 188 tests across 20 files, a full `pnpm build` compiling every route, and `git diff --check` passed. Ten new unit tests cover the search tokenizer, including the stripping of the `or(...)` and `ilike` metacharacters that would otherwise let a term alter the query. Fourteen labelled `[QA]` transactions and two accounts were seeded into the local stack to exercise the feature; in the browser, search by description returned the two Netflix rows, search by `agua` matched a transaction through its category alone (its description contains no such word), and `coto super` matched only the two Coto rows while excluding `Supermercado Dia`, confirming term-AND across fields. Chip removal, the filter count badge, and combined search-plus-filter were checked in dark and light at desktop and 375 px; a DOM measurement reports no page-level overflow and nothing clipped outside a scroll container.
- Open: the seeded `[QA]` rows and the `sage-review@local.test` admin account live only in the local database and should be dropped before any populated-data judgement is treated as real; `supabase db reset` clears both. Search covers text fields and related names but not amounts or dates, and matching is substring-based rather than typo-tolerant — trigram matching via `pg_trgm` would need a migration and was not attempted. Checkpoint 4 still needs the 768–1366 px tablet/notebook band and the account/asset detail states.
- Ruled out: filtering the result set on the client, which would have limited search to the rows the current period already returned and broken the repository's URL-as-filter-source convention. Also ruled out matching category and account names through PostgREST embedded filters, which cannot express an OR spanning the parent row and its relations; resolving names to ids first keeps it to one query per term. The directional green/red sparklines were not kept, because the adjacent signed percentage badge already encodes direction and the contract reserves red for cases warranting attention.
- Files that matter: components/transactions/transactions-filters.tsx, lib/transaction-search.ts, lib/transaction-search.test.ts, lib/actions/transactions.ts, app/(dashboard)/transacciones/page.tsx, components/configuracion/settings-permissions.tsx, components/cotizaciones/, components/ui/sparkline-chart.tsx, app/globals.css, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Square the Phase 4 settings, administration, and quotation interiors

- Changed: removed page-local stock geometry from the component interiors that the already-composed Phase 4 page shells render — eight `components/configuracion` tabs, five `components/admin` components, and four `components/cotizaciones` components. Dropped `rounded-md`/`rounded-lg` from structural panels, empty states, grid wrappers, and the ARS/USD toggle; replaced the hand-rolled crypto search dropdown's `shadow-lg` with a `border-foreground` outline; squared the decorative clock chip on pending deletion requests. Kept functional circles: `h-2 w-2` dot indicators and the data-coloured member/coin avatars. The authenticated review then exposed four defects that were fixed in the same pass: the pending-deletions empty state still centred itself in a `min-h-[60vh]` wrapper and left a dead gap under its indexed section heading; the system `Intervalo de actualización` select clipped its own value at 375px; and three action clusters on `/cotizaciones` (live-rate refresh/sync, `Aplicar todas al formulario`, and the crypto USD/ARS toggle with its refresh) overflowed the mobile viewport outside any scroll container, making those buttons unreachable. No data, behavior, copy, or navigation changed.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, all 178 tests, a full `pnpm build` compiling every route, and `git diff --check` passed. An authenticated local browser pass using a purpose-made local admin account covered `/configuracion` (Veraz, Categorías, Notificaciones, Directorio), `/admin/usuarios`, `/admin/permisos`, `/admin/solicitudes`, `/admin/sistema` including its Cotizaciones tab, and `/cotizaciones`, in dark and light themes at desktop and 375 px. The crypto search dropdown was opened and confirmed legible above the content behind it with no shadow. After the fixes a DOM measurement reports no page-level horizontal overflow and no element clipped outside an `overflow-x-auto` container at 375 px; desktop retains the side-by-side header composition.
- Open: Checkpoint 4 still needs populated-data density — the local account holds no financial records, so table and list density at realistic volume remains unverified — plus account/asset detail states and the 768–1366 px tablet/notebook band. The `/admin/permisos` grid columns do not align across rows because each row sizes its own selects; this is a density defect the checkpoint should judge. Sub-section headings inside the settings and admin tab bodies still use the legacy `text-sm font-semibold` role rather than a mono or display role, left for Lux's hierarchy judgment. The four `/cotizaciones` rate series still carry raw blue/orange/purple/emerald hues and the crypto medallions carry per-coin brand colours; both are the most visible remaining breaks from the tri-tone contract and belong to Phase 5.
- Ruled out: adding explicit `border-border` tokens to bare `border` utilities — `app/globals.css` already applies `border-border` to `*` in its base layer, so the change would have been rendering-neutral diff noise, and the previous Phase 4 commit deliberately left bare `border` in `assets-list.tsx` and `settings-sistema.tsx`. Also ruled out migrating the chart tooltips and the rate-series colours, which belong to Phase 5, and the public `/about` and `/auth/sign-up-success` routes, which sit outside the Phase 4 route families.
- Files that matter: components/configuracion/, components/admin/pending-requests.tsx, components/admin/settings-sistema.tsx, components/admin/, components/cotizaciones/exchange-rate-form.tsx, components/cotizaciones/crypto-prices-panel.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-17 — Begin Phase 4 page composition on the draft PR

- Changed: established numbered editorial sections and consistent content widths across the dashboard, balances, transactions, subscriptions, accounts, assets, quotations, projections, and profile; brought the settings and admin layouts into the same grid; removed page-local rounded or stock control treatments encountered in those routes. Updated the migration plan to mark Phase 3 closed and Phase 4 in progress. Data operations and navigation behavior were not changed.
- Verified: `pnpm typecheck`, `pnpm lint` (including the date guard), all 178 tests, `git diff --check`, and a network-enabled `pnpm build` passed. Authenticated local browser review covered nine route families in dark mode at desktop and 390 px mobile, plus the light dashboard; the checked pages rendered without a page-level horizontal overflow or an application error. Browser diagnostics included an old invalid-refresh-token error before the fresh local sign-in and the previously recorded partial auto-sync warning.
- Open: this is a Phase 4 implementation checkpoint, not Checkpoint 4 approval. Populated-data density, account/asset detail states, admin routes, and tablet/notebook widths still need review; the preview environment is the next user-facing check. Phase 5 retains chart presentation and finance semantics.
- Ruled out: changing chart color and tooltip semantics during the page-composition pass, or changing financial data behavior to populate the local review account; both would cross the approved phase boundary. The first sandboxed build failed solely because it could not reach Google Fonts; the network-enabled rerun compiled all routes.
- Files that matter: app/(dashboard)/, components/dashboard/, components/transactions/, components/suscripciones/, components/cuentas/, components/activos/, components/balance/, components/proyecciones/, components/admin/, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Close the remaining Phase 3 shared-primitives gaps

- Changed: added accessible Spanish descriptions to every remaining live dialog across subscriptions, profile, and assets; squared `RoleBadge`, dialog-local structural panels, carousel controls, and the dormant shared menu/navigation/empty/field/item primitives; and replaced the subscription trial badge's raw red utilities with semantic destructive tokens. Functional circles remain limited to switches, radios, sliders, avatars, progress/scroll indicators, and the drawer handle. Card rounding remains the approved slight exception, and chart tooltip geometry remains deferred to Phase 5.
- Verified: the dialog inventory reports no `DialogContent` consumer without `DialogDescription`; the shared UI scan reports no non-chart positive shadow, English `Close` copy, or raw red/green/blue/sky utility. `pnpm typecheck`, `pnpm lint` including the date-contract guard, all 178 tests, and the network-enabled production build passed. Authenticated local browser checks confirmed subscription and asset dialogs expose `aria-describedby`, render square and shadowless, and contain no unintended rounded descendants. The React best-practices review found no new hook, rendering, data-fetching, or bundle concerns because the changes are static copy and classes.
- Open: confirm the completed Phase 3 treatment on the PR preview before moving to Phase 4. The local browser still reports the existing auto-sync partial-success warning when upstream price refreshes are unavailable; it is unrelated to the shared-primitives migration.
- Ruled out: migrating chart tooltip presentation early or flattening functional circular controls; both would cross the approved phase contract. Removing the slight shared card radius was also deferred because the documented system permits small functional rounding and Phase 4 owns page-local surface composition.
- Files that matter: components/ui/, components/suscripciones/subscription-details-modal.tsx, components/suscripciones/subscription-form.tsx, components/perfil/avatar-crop-dialog.tsx, components/activos/dual-investment-settle-dialog.tsx, components/activos/asset-detail-modal.tsx, components/activos/dual-investment-form.tsx, components/activos/asset-form.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Re-audit the Phase 3 local checkpoint

- Changed: performed a fresh authenticated local audit of the Phase 3 transaction, account, and settings checkpoint in dark mode, including desktop and 390×844 mobile layouts, and cross-checked the shared primitive source against the theme-independent contract. No application code changed.
- Verified: transaction selects, tables, and transaction/account dialogs resolve to square, shadowless geometry; dialogs expose Spanish titles, descriptions, and `Cerrar` labels; switches retain functional circular geometry; mobile routes and dialogs stay within the viewport without body overflow; settings tabs remain horizontally usable on mobile. The browser console reported only the existing local auto-sync partial-success warning. A source scan found no non-chart positive shadows, English shared `Close` copy, or raw red/green/blue/sky utilities in `components/ui`.
- Open: Phase 3 is not yet a clean gate. Seven live dialogs outside the three checkpoint routes still omit `DialogDescription` (`subscription-details-modal`, `subscription-form`, `avatar-crop-dialog`, `dual-investment-settle-dialog`, `asset-detail-modal`, `dual-investment-form`, and `asset-form`), and the live `RoleBadge` primitive retains generic rounded geometry. Several unused shadcn primitives also retain stock rounded classes; those do not affect the current application but should be removed or normalized before claiming the shared-primitives layer is fully migrated. Chart tooltip geometry remains intentionally deferred to Phase 5.
- Ruled out: treating the checkpoint-route browser pass alone as proof that every shared primitive is aligned; the source inventory shows accessibility and geometry gaps outside those routes. Card rounding was not classified as a Phase 3 defect because the current contract permits slight functional rounding and Phase 4 explicitly owns page-local surface composition.
- Files that matter: components/ui/role-badge.tsx, components/ui/card.tsx, components/ui/chart.tsx, components/suscripciones/subscription-details-modal.tsx, components/suscripciones/subscription-form.tsx, components/perfil/avatar-crop-dialog.tsx, components/activos/dual-investment-settle-dialog.tsx, components/activos/asset-detail-modal.tsx, components/activos/dual-investment-form.tsx, components/activos/asset-form.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Implement and audit the Phase 3 shared-primitives checkpoint

- Changed: migrated shared inputs, selects, overlays, dialogs, menus, tabs, feedback, date controls, toggles, grouped controls, and auxiliary navigation primitives to the square, shadowless Tri-Swiss grammar. Added Spanish close/default command copy and accessible descriptions to the transaction and account dialogs. Reworked the settings tab treatment, corrected its mobile stacking and action overflow, and moved the theme selector to a hydration-stable external-store subscription. Removed remaining non-chart shadows from the shared UI layer; functional circles remain for switches, radios, sliders, avatars, and indicators.
- Verified: `git diff --check`, `pnpm typecheck`, `pnpm lint` including the date-contract guard, all 178 tests, and the network-enabled production build passed. Authenticated local browser checks covered transactions, open select menus, transaction and account dialogs, settings tabs and controls, light/dark themes, 1440×900 desktop, and 390×844 mobile. The refreshed browser session reported no console warnings or errors; the account dialog exposes its description and Spanish `Cerrar` label, and mobile settings content/actions remain within the viewport.
- Open: review transactions, accounts, and settings on the refreshed PR preview in both themes before approving Phase 3. Chart tooltip geometry remains intentionally deferred to Phase 5. Page-local rounded surfaces remain Phase 4 composition work rather than shared-primitive work.
- Ruled out: flattening functional round controls would weaken their affordances; migrating chart tooltip presentation without its chart semantics would cross the approved phase boundary. The first sandboxed build failed only because Google Fonts were unreachable; the network-enabled rerun compiled all routes.
- Files that matter: components/ui/, components/layout/theme-toggle.tsx, components/financial/multi-currency-amounts.tsx, components/cuentas/account-form.tsx, components/cuentas/account-details-modal.tsx, components/transactions/transaction-details-modal.tsx, app/(dashboard)/configuracion/settings-client.tsx, components/configuracion/settings-veraz.tsx, components/configuracion/settings-notifications.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Resolve the final Phase 2 shell findings

- Changed: made the notebook utility cluster compact so the masthead preserves its 112px grid at 1024px, increased mobile theme/menu targets to 40px while hiding redundant wordmark text on narrow phones, and finished Spanish shell copy with `Resumen`, `Administrador`, and `Cerrar sesión`.
- Verified: `git diff --check`, `pnpm typecheck`, `pnpm lint` including the date-contract guard, all 178 tests, and `pnpm build` passed. The authenticated browser pass confirmed the desktop rail and masthead both remain 112px at 1024x768, with no body overflow; at 390x844 the four top-bar controls measure 40px, fit without overflow, and the drawer still locks/unlocks background scrolling, marks the current route, and fully closes. The narrow wordmark reduces to the existing `HI` mark by design.
- Open: publish the commit and confirm the draft PR deployment. Phase 3 owns the shared account-dialog warning, English close label, stock geometry, and other primitive-level inconsistencies found during the form-route audit.
- Ruled out: modifying dialog primitives in this commit would mix the Phase 3 contract into the responsive-shell checkpoint.
- Files that matter: components/layout/header.tsx, components/layout/mobile-navigation.tsx, components/layout/theme-toggle.tsx, components/dashboard/privacy-toggle.tsx, components/layout/sidebar.tsx, components/layout/sidebar-user.tsx, components/ui/role-badge.tsx, app/(dashboard)/page.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Audit the complete Phase 2 responsive-shell checkpoint

- Changed: performed an authenticated local browser review of the dashboard shell, dense transactions route, account/form route, and mobile navigation at 1440x900, 1366x768, 1024x768, 768x1024, and 390x844 in light and dark themes. No application code changed during the audit.
- Verified: the desktop rail and 112px masthead align at 1440px and 1366px; tablet/mobile switch to the compact top bar without body overflow; dense tables retain intentional local horizontal scrolling; the drawer locks background scrolling, exposes Spanish accessible names, marks the active route, scrolls independently, and closes after navigation; the account route and form dialog fit mobile width and scroll vertically; unauthenticated protected routes redirect to login and the existing layout-level authentication remains intact.
- Open: at 1024px the full desktop utility cluster wraps and grows the header to 157px, breaking the shell baseline; compact theme controls measure 28px and the menu trigger 36px on mobile, below a comfortable touch target; shell copy still includes `Dashboard`, `Admin`, and `Cerrar sesion`. The account dialog also reports a missing Radix description and exposes an English `Close` label, but those belong to the Phase 3 shared-dialog pass rather than Phase 2.
- Ruled out: page-card geometry, account-dialog styling, filter composition, and table internals are visible in the checkpoint but remain Phase 3/4 work; treating them as shell defects would collapse the approved phase boundaries.
- Files that matter: components/layout/sidebar.tsx, components/layout/mobile-navigation.tsx, components/layout/header.tsx, components/layout/sidebar-user.tsx, components/layout/theme-toggle.tsx, components/ui/role-badge.tsx, app/(dashboard)/layout.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Keep transaction-type badges solid in dark mode

- Changed: removed the dark-theme tint overrides from ingreso, gasto, and transferencia badges so their filled treatment is consistent across themes. Paired each semantic fill with its existing semantic foreground token so the dark-theme cream ingreso badge retains ink text. Aligned the desktop page masthead's minimum height with the sidebar identity block so their bottom rules meet on one grid line.
- Verified: traced the badge discrepancy to `getTransactionTypeBadgeStyle` and the rule offset to independently sized shell regions; added a focused regression test covering all three transaction types and the absence of dark background overrides. Type checking, lint/date guard, focused tests, and preview deployment remain to be run before publishing the checkpoint update.
- Open: confirm the three fills in the dark transaction list and the masthead/sidebar rule alignment after the draft PR preview refreshes. Other status, account, asset, and subscription badge families remain part of the Phase 3 shared-primitives pass.
- Ruled out: changing every badge helper from a transaction-table screenshot would cross the approved Phase 2 boundary and obscure the checkpoint feedback.
- Files that matter: lib/utils.ts, lib/utils.test.ts, components/layout/header.tsx, JOURNAL.md, PR #118.

## 2026-09-15 — Close Checkpoint 1 and implement the responsive application shell

- Changed: recorded Checkpoint 1 approval and began Phase 2 only after its final gate passed. Rebuilt the authenticated shell around the ledger-grid `HI` identity, grouped mono navigation, Swiss-red active state, quiet version/environment metadata, indexed route masthead, responsive utility grouping, and a mobile top bar with an accessible navigation drawer. Preserved the server layout's authentication, settings, timezone, data-scope, and refresh behavior.
- Verified: the branch and draft PR head matched before Phase 2; Vercel checks for the approved foundation were green; all 175 tests passed. After the shell changes, `git diff --check`, `pnpm typecheck`, `pnpm lint` including the date-contract guard, all 175 tests, and `pnpm build` passed. The first sandboxed build could not fetch Google Fonts; the network-enabled rerun compiled all routes, ruling out an application build failure.
- Open: commit and push the Phase 2 checkpoint, then inspect the dashboard, transactions, and one form route in both themes at large desktop, notebook, tablet, and mobile widths. Drawer navigation, keyboard focus, header wrapping, and dense-route horizontal behavior require preview confirmation; page interiors remain intentionally unchanged until later phases.
- Ruled out: changing page composition or shared primitive styling in this phase would blur the shell checkpoint. The mobile drawer reuses the same navigation tree instead of creating a second route model.
- Files that matter: app/(dashboard)/layout.tsx, components/layout/sidebar.tsx, components/layout/mobile-navigation.tsx, components/layout/header.tsx, components/layout/sidebar-user.tsx, components/layout/data-scope-toggle.tsx, components/layout/orphaned-scope-toggle.tsx, components/dashboard/privacy-toggle.tsx, components/ui/sheet.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Audit and close the missing Checkpoint 1 foundation work

- Changed: corrected the duplicate Tailwind font-role registration exposed by the audit, added the transitional Tri-Swiss stroke treatment for existing Lucide icons, introduced reusable label/annotation/section-heading patterns, and added a protected component sample at `/admin/sistema/tri-swiss` covering both themes, typography roles, colors, surfaces, controls, focus, feedback, a dialog, and dense tabular data.
- Verified: the audit classified palette, font loading, backdrop, and dark-border hierarchy as present; it identified the component sample and icon treatment as missing and the typography registration as defective. Font-role and foundation-pattern searches now match the contract; `pnpm typecheck`, `pnpm lint` including the date-contract guard, and `pnpm build` passed, including generation of `/admin/sistema/tri-swiss`. The React checklist found no hook, behavior, or rendering-structure issue in the static sample.
- Open: review the sample in light and dark modes, including keyboard focus and narrow widths; remove this unlinked review route before the final release unless it earns a permanent administrative role.
- Ruled out: advancing to the shell with an incomplete foundation would make later visual defects ambiguous and violate the approved phase gates.
- Files that matter: app/globals.css, app/(dashboard)/admin/sistema/tri-swiss/page.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Separate dark border contrast by information density

- Changed: replaced the unsuccessful global-only border adjustment with density-aware dark treatments: faint repeated table rows, medium table headers/outlines, and medium card outlines while preserving explicit structural borders.
- Verified: the supplied dashboard and transaction screenshots show glare across both repeated row rules and large card perimeters; source inspection confirms both came from undifferentiated shared primitives. `git diff --check`, `pnpm typecheck`, `pnpm lint` including the date-contract guard, and `pnpm build` passed; the React checklist found no behavior or rendering-structure changes.
- Open: confirm row separation, card boundaries, and table outline hierarchy after the refreshed dark preview deploys.
- Ruled out: a third global token reduction repeats the same failed approach and cannot express the necessary hierarchy between dense rows and structural outlines.
- Files that matter: components/ui/table.tsx, components/ui/card.tsx, components/transactions/transactions-table.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Lower repeated dark-rule contrast after preview review

- Changed: reduced the dark `border` token from medium warm grey to charcoal so repeated full-width table rows no longer accumulate into a bright ruled field; explicit `border-foreground` structural outlines remain full cream.
- Verified: source inspection confirms the transaction header and rows inherit the global border token through the shared table primitive; there is no foreground-color override causing the glare. `git diff --check`, `pnpm lint` including the date-contract guard, and `pnpm build` passed.
- Open: confirm the transaction list at the same dark-theme viewport after the refreshed preview deploys, and ensure card/input boundaries remain sufficiently visible.
- Ruled out: a transaction-only opacity patch would conceal the system-level problem and leave the same excessive repetition in other tables.
- Files that matter: app/globals.css, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Refine the foundation from Checkpoint 1 feedback

- Changed: softened the repeated dark-mode border token while retaining full-cream structural borders through `foreground`; migrated legacy UI headings from the newly-correct serif role to `font-display`; and assigned dashboard financial figures and countdown data explicitly to tabular Space Mono.
- Verified: inspected the supplied dark dashboard and transaction screenshots and traced the glare to the full-cream global border token and the slab figures to legacy `font-serif` classes. `git diff --check`, `pnpm typecheck`, `pnpm lint` including the date-contract guard, and `pnpm build` passed; the React checklist found no behavior, hook, accessibility, or rendering changes beyond class roles.
- Open: later component and page phases still need to remove raw colors, shadows, unnecessary radii, and transitional finance aliases. The revised border intensity and figure typography need preview confirmation after push.
- Ruled out: reverting `font-serif` to Space Mono would hide role misuse again; weakening `foreground` globally would also damage text and intended structural borders.
- Files that matter: app/globals.css, app and component heading sites, dashboard financial cards, docs/DESIGN_SYSTEM.md, JOURNAL.md, PR #118.

## 2026-09-15 — Prepare the Tri-Swiss preview branch

- Changed: advanced the redesign branch to feature release `0.29.0` and added matching public and developer-facing release notes so the draft preview identifies the intended release consistently.
- Verified: version values and changelog placement were inspected; `pnpm typecheck`, `pnpm lint` including the date-contract guard, and `git diff --check` passed. The foundation also passed a production build before this metadata-only change.
- Open: push the branch, create the draft PR, and confirm its Vercel preview checks. The release notes describe the current foundation and will be expanded as later redesign phases land.
- Ruled out: leaving the preview at `0.28.0` would make iterative feedback ambiguous and violate the repository's pre-PR release convention.
- Files that matter: package.json, lib/changelog.ts, CHANGELOG.md, JOURNAL.md.

## 2026-09-15 — Establish the Tri-Swiss token and typography foundation

- Changed: aligned light and dark palette tokens with Tri-Swiss, introduced the governed turquoise highlight, mapped legacy finance aliases into the restricted palette for the migration period, added the display-font role, loaded Zilla Slab for true editorial serif use, and changed the default body role from mono to sans.
- Verified: `pnpm typecheck`, `pnpm lint` including the date-contract guard, and `pnpm build` passed. The first sandboxed build attempt could not reach Google Fonts; the same build passed with network access, ruling out an application build failure.
- Open: existing components still misuse `font-serif`, raw colors, radii, and shadows; the transitional finance aliases remain until those components encode meaning without color. Visual inspection belongs to Checkpoint 1 after the component sample exists.
- Ruled out: removing the legacy finance tokens immediately would leave existing screens with unresolved styling during the staged migration inside this branch.
- Files that matter: app/globals.css, app/layout.tsx, docs/DESIGN_SYSTEM.md, JOURNAL.md.

## 2026-09-15 — Establish the integral Tri-Swiss redesign plan

- Changed: replaced the stale Duotone Swiss notes with the product-specific Tri-Swiss contract, current migration inventory, single-PR phases, preview checkpoints, release strategy, and verification gates. Created `codex/tri-swiss-site-redesign` from merged `main`.
- Verified: reviewed all 19 protected routes, shared UI inventory, chart imports, icon usage, and representative style-pattern counts against Tri-Swiss; `git diff --check` passed and the documentation diff was inspected before commit.
- Open: Phase 0 still needs the detailed legacy-role mapping. The draft PR and preview will be opened after the `0.29.0` metadata is prepared.
- Ruled out: separate redesign PRs and a parallel legacy theme were rejected because both preserve visual collisions; one long-lived PR with coherent commits and preview checkpoints is the approved model.
- Files that matter: docs/DESIGN_SYSTEM.md, JOURNAL.md.

## 2026-09-15 — Approve the login identity release merge

- Changed: recorded the approved handoff of PR #117 for merge into `main`; no application behavior changed after preview approval.
- Verified: the PR is mergeable at commit `c7c6a27`, targets `main`, and both Vercel checks passed before this log entry.
- Open: the merge and Git-integrated production deployment remain to be confirmed. A separate site-wide visual review follows the merge.
- Ruled out: a manual Vercel promotion is unnecessary because `main` owns the production deployment path.
- Files that matter: JOURNAL.md, PR #117.

## 2026-09-15 — Surface the version in login metadata

- Changed: added the current `APP_VERSION` beside the access label in the login identity panel, separated by a short neutral rule. The value stays synchronized with release metadata instead of duplicating a literal version string.
- Verified: source review confirms the label reads the canonical exported version. `pnpm typecheck`, `pnpm lint` (including the date-contract guard), `pnpm test` (19 files, 175 tests), and `pnpm build` passed.
- Open: the metadata density needs visual inspection on PR #117 at narrow widths.
- Ruled out: placing the version near the wordmark or form heading would give release metadata too much visual weight.
- Files that matter: app/auth/login/page.tsx, lib/changelog.ts, CHANGELOG.md, JOURNAL.md, PR #117.

## 2026-09-15 — Compact the login theme selector

- Changed: replaced the login selector's icon-and-word presentation with compact L/D/S controls, constrained the shared selector container to intrinsic width, and aligned it subtly opposite the access metadata. The authenticated header retains its existing responsive icons and labels.
- Verified: source review confirms the compact variant changes presentation only; the full Spanish names remain available through each button's title and accessible label. `pnpm typecheck`, `pnpm lint` (including the date-contract guard), `pnpm test` (19 files, 175 tests), and `pnpm build` passed.
- Open: the revised control density and touch targets need visual inspection on PR #117.
- Ruled out: shrinking the whole shared selector would degrade the authenticated header; the compact treatment is explicitly opt-in from the login page.
- Files that matter: app/auth/login/page.tsx, components/layout/theme-toggle.tsx, lib/changelog.ts, CHANGELOG.md, JOURNAL.md, PR #117.

## 2026-09-15 — Add theme selection to the login identity panel

- Changed: reused the existing Claro/Oscuro/Sistema selector beneath the login identity metadata, with labels forced visible in this context. Added `aria-label` and `aria-pressed` semantics to all theme buttons while preserving the compact header rendering.
- Verified: source review confirms the login and authenticated header share the same persistence and system-theme implementation. `pnpm typecheck`, `pnpm lint` (including the date-contract guard), `pnpm test` (19 files, 175 tests), and `pnpm build` passed.
- Open: control width and visual balance need inspection in the PR #117 desktop and mobile previews.
- Ruled out: a login-specific theme state implementation would duplicate localStorage, media-query, and root-class behavior.
- Files that matter: app/auth/login/page.tsx, components/layout/theme-toggle.tsx, lib/changelog.ts, CHANGELOG.md, JOURNAL.md, PR #117.

## 2026-09-15 — Build the editorial split login

- Changed: replaced the centered generic login card and dollar badge with a responsive two-panel authentication composition. Added a custom ledger-grid `HI` SVG mark, a large two-line brand moment, Spanish supporting copy, and a quieter form panel; mobile stacks the identity above the unchanged authentication form.
- Verified: source review confirms `login` remains the form action and onboarding-dependent signup links retain their behavior. `pnpm typecheck`, `pnpm lint` (including the date-contract guard), `pnpm test` (19 files, 175 tests), and `pnpm build` passed.
- Open: the split proportions, logo legibility, backdrop balance, and mobile stacking need visual inspection on PR #117.
- Ruled out: sign-up and error screens remain unchanged for this prototype; broadening the new shell before approving the login direction would turn an identity experiment into an auth-wide refactor.
- Files that matter: app/auth/login/page.tsx, components/brand/home-intelligence-mark.tsx, package.json, lib/changelog.ts, CHANGELOG.md, JOURNAL.md, PR #117.

## 2026-09-15 — Raise the backdrop presence after preview review

- Changed: raised image opacity to 40% in light mode and 38% in dark mode, reduced the flat semantic veil to 30%/35%, and eased the lower gradient to 55%. Foreground surfaces and the artwork remain unchanged.
- Verified: the second preview screenshot confirms the first adjustment remained visually muted because all three opacity layers still compounded. `pnpm typecheck` and `pnpm lint` (including the date-contract guard) passed.
- Open: the new balance needs another visual pass on PR #117, particularly behind dense authenticated screens.
- Ruled out: another five-point-only adjustment would repeat the ineffective approach; this revision makes the image materially clearer while retaining semantic overlays.
- Files that matter: components/layout/site-backdrop.tsx, JOURNAL.md, PR #117.

## 2026-09-15 — Prepare the backdrop contrast preview PR

- Changed: prepared the approved contrast adjustment as patch release `0.27.1`, including package, public in-app, and developer changelog metadata.
- Verified: the source change and release metadata are internally aligned. `pnpm typecheck`, `pnpm lint` (including the date-contract guard), `pnpm test` (19 files, 175 tests), and `pnpm build` passed.
- Open: the preview deployment and visual review remain pending.
- Ruled out: the image assets, crop, route ownership, database, and dependencies do not change.
- Files that matter: components/layout/site-backdrop.tsx, package.json, lib/changelog.ts, CHANGELOG.md, JOURNAL.md.

## 2026-09-15 — Lift the site backdrop contrast

- Changed: increased the backdrop image opacity by five percentage points in both themes and reduced the two semantic muting overlays by five points through the middle and lower frame. The composition, crop, and foreground surfaces are unchanged.
- Verified: the screenshot shows the dark artwork was being compounded by image opacity plus two dark overlays. `pnpm typecheck` and `pnpm lint` (including the date-contract guard) passed.
- Open: the revised balance still needs visual inspection in both themes and across application screens.
- Ruled out: regenerating or recoloring the artwork is unnecessary; the source image retains sufficient detail and the loss occurs in presentation-layer opacity.
- Files that matter: components/layout/site-backdrop.tsx, JOURNAL.md.

## 2026-09-15 — Approve the site-wide backdrop merge

- Changed: recorded the approved handoff of PR #116 for merge into `main`; no application behavior changed after preview approval.
- Verified: the PR is open at commit `9462f27`, targets `main`, and both Vercel checks passed before this log entry.
- Open: the merge and the production deployment triggered by `main` remain to be confirmed.
- Ruled out: a separate manual Vercel deployment is unnecessary because this repository uses Git-integrated deployments.
- Files that matter: JOURNAL.md, PR #116.

## 2026-09-15 — Extend the editorial backdrop site-wide

- Changed: moved the theme-aware artwork from the dashboard page into the root application layout so it appears behind the login screen and every route. Full-page route shells are now transparent while cards, the sidebar, and the sticky About header retain their semantic surfaces; the artwork remains muted beneath two background overlays and a vertical fade.
- Verified: source inspection confirms a single fixed backdrop instance owns the light/dark image selection and the dashboard remains a Server Component. `pnpm typecheck`, `pnpm lint` (including the date-contract guard), `pnpm test` (19 files, 175 tests), and `pnpm build` passed.
- Open: light/dark contrast and responsive cropping still need inspection on the updated PR preview.
- Ruled out: duplicating the backdrop in authentication and dashboard layouts would create competing ownership and repeated client logic.
- Files that matter: app/layout.tsx, components/layout/site-backdrop.tsx, app/(dashboard)/layout.tsx, app/(dashboard)/page.tsx, app/auth/, app/about/page.tsx, lib/changelog.ts, CHANGELOG.md, JOURNAL.md.

## 2026-09-15 — Prepare dashboard backdrop preview PR

- Changed: finalized the dashboard backdrop feature for review on a preview deployment, including the `0.27.0` package version, in-app release note, developer changelog entry, and PR #116.
- Verified: `pnpm typecheck`, `pnpm lint` (including the date-contract guard), `pnpm test` (19 files, 175 tests), and `pnpm build` passed on the feature branch. `git diff --check` passed, and Vercel reported the PR preview deployment ready.
- Open: authenticated visual inspection of the light and dark themes across responsive breakpoints remains for the preview environment.
- Ruled out: no database migration, dependency change, or production deployment is part of this feature.
- Files that matter: app/(dashboard)/page.tsx, components/dashboard/dashboard-backdrop.tsx, public/images/, lib/changelog.ts, package.json, CHANGELOG.md, JOURNAL.md.

## 2026-09-15 — Integrate themed dashboard backdrop

- Changed: added a dashboard-only decorative backdrop behind the top content region. A small client component follows the existing root `.dark` class, renders only the active light/dark asset through `next/image`, uses a right-biased responsive crop, lowers opacity, and fades into the semantic page background. Added 4K WebP delivery derivatives while retaining the PNG masters.
- Verified: `pnpm typecheck`, `pnpm lint` (including the date-contract guard), and `pnpm build` passed; the build required network access for the existing Google Fonts. Both WebPs are 3840×2160 and about 0.4 MB each, versus roughly 9 MB for each PNG master. The dashboard request compiled and redirected unauthenticated users as expected.
- Open: authenticated visual verification across desktop/mobile and live theme switching was not possible because the local Supabase stack/session was unavailable, the browser controller was unavailable, and the repository's browser-verification CLI is not installed.
- Ruled out: changing `images.unoptimized: true` globally would alter unrelated image behavior. The backdrop therefore imports compressed WebP assets directly; only one mode is mounted and downloaded at a time.
- Files that matter: components/dashboard/dashboard-backdrop.tsx, app/(dashboard)/page.tsx, public/images/dashboard-financial-editorial-bg-lux-light.webp, public/images/dashboard-financial-editorial-bg-lux-dark.webp, public/images/dashboard-financial-editorial-bg-lux-light.png, public/images/dashboard-financial-editorial-bg-lux-dark.png, next.config.mjs, JOURNAL.md.

## 2026-09-15 — Produce 4K Swiss backgrounds and review UI integration

- Changed: regenerated both Lux Visual Systems backgrounds for higher fidelity, upscaled the returned renders to exact 3840×2160 PNGs, and removed the two non-Swiss blue/ochre project copies at the user's request.
- Verified: visually inspected the 4K light/dark pair after resampling, confirmed exact dimensions and RGB format, checked that only the two Swiss assets remain under `public/images/`, and inspected the dashboard shell, page composition, theme initialization, header, and global color tokens for integration options.
- Open: the built-in generator returned 1672×941 despite the 4K prompt, so the saved assets are Lanczos-upscaled remasters rather than native 4K generations. UI integration, responsive crops, card contrast, bandwidth impact, and optimized delivery formats remain unimplemented and untested.
- Ruled out: a global shell background would affect every protected route and add visual noise; direct full-opacity placement behind dense dashboard cards would compromise hierarchy. The deleted project copies remain recoverable from Codex's generated-image store.
- Files that matter: public/images/dashboard-financial-editorial-bg-lux-light.png, public/images/dashboard-financial-editorial-bg-lux-dark.png, app/(dashboard)/page.tsx, app/(dashboard)/layout.tsx, app/globals.css, components/theme-provider.tsx, JOURNAL.md.

## 2026-09-15 — Remix dashboard backgrounds in Lux Visual Systems

- Changed: created separate light and dark Lux Visual Systems remixes of the Argentine financial-editorial dashboard background. The pair preserves the Buenos Aires subject and quiet center while adopting the canonical cream/black fields, red-led accents, Swiss grid, registration marks, halftone, and analogue print texture.
- Verified: visually inspected both renders and confirmed both saved PNGs are 1672×941 RGB. The modes share composition and hierarchy; the originals remain unchanged.
- Open: neither pair is integrated into the dashboard, so contrast behind real cards and responsive crops remain untested.
- Ruled out: generic palette inversion and unrelated anime/fantasy subjects were excluded; the master board supplied system grammar, while the mode-matched wide boards supplied tonal guidance only.
- Files that matter: public/images/dashboard-financial-editorial-bg-lux-light.png, public/images/dashboard-financial-editorial-bg-lux-dark.png, public/images/dashboard-financial-editorial-bg.png, public/images/dashboard-financial-editorial-bg-dark.png, JOURNAL.md.

## 2026-09-15 — Generate dark financial-editorial background

- Changed: derived a dark-mode companion from the light dashboard background, preserving its composition and saving it as a separate project asset; no application component references either image yet.
- Verified: inspected the rendered edit and confirmed the saved PNG is 1672×941 RGB. The quiet center, Buenos Aires skyline, plants, chart geometry, paper texture, and ochre accent remain present under a blue-charcoal nocturnal palette.
- Open: contrast behind actual dashboard surfaces and responsive crops remains untested because the images have not been integrated into the interface.
- Ruled out: regenerating a separate composition would weaken light/dark continuity; the light source asset was preserved unchanged.
- Files that matter: public/images/dashboard-financial-editorial-bg.png, public/images/dashboard-financial-editorial-bg-dark.png, JOURNAL.md.

## 2026-09-15 — Generate financial-editorial dashboard background

- Changed: generated a restrained 16:9 Argentine financial-editorial background and saved it as a project asset; no application component references it yet.
- Verified: inspected the generated composition and confirmed the saved PNG is 1672×941 RGB, with a quiet center, edge-weighted detail, no text, and no logos or currency imagery.
- Open: visual behavior behind the actual dashboard cards and responsive crops remains untested because the asset has not been integrated into the interface.
- Ruled out: UI integration was not inferred from the request to try image generation; the original generated artifact remains in Codex's generated-image store.
- Files that matter: public/images/dashboard-financial-editorial-bg.png, JOURNAL.md.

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

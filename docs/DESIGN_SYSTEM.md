# Home Intelligence — Tri-Swiss Design System

This is the product-specific visual contract and migration plan for Home Intelligence. It replaces the earlier Duotone Swiss notes. The source language is Lux Solari's Tri-Swiss house system, using its **Space** typography flavor.

The redesign ships through one long-lived pull request and one Vercel preview. Implementation proceeds in coherent commits and visual checkpoints so the application changes as one system without losing reviewable intermediate states.

## 1. Product direction

Home Intelligence must speak one visual language across authentication, navigation, financial summaries, dense tables, forms, administration, and responsive layouts. The login identity introduced in `0.28.0` is the reference plate. Authenticated screens use the same grammar in a quieter, denser register.

This is not a page-by-page polish pass. Shared tokens, typography, shell, and primitives change first; pages are then recomposed from those foundations.

### Governing principles

- Ink and warm cream dominate every surface.
- Swiss Red handles actions, destructive states, focus, and selective structural emphasis.
- Pastel Turquoise is a governed, non-semantic highlight.
- Hierarchy comes primarily from typography, spacing, alignment, borders, and contrast.
- Borders remain visible; shadows are not used.
- Corners are square by default and only slightly rounded where function benefits.
- Each page has one clear brand moment. Interior pages do not repeat the login's theatrical wordmark.
- Decorative imagery remains grayscale or duotone and subordinate to financial information.
- The system must survive large desktop, laptop, tablet, and mobile layouts.

## 2. Palette and governance

Use semantic tokens. Raw color utilities and hexadecimal colors do not belong in application markup.

### Light mode

| Token | Value | Role |
|---|---:|---|
| `--background` | `#f5efe0` | Warm cream page background |
| `--foreground` | `#000000` | Ink text, controls, and structural borders |
| `--card` | `#faf6ec` | Raised surface through color step only |
| `--primary` | `#d3281b` | Swiss Red action, destructive state, focus, selective emphasis |
| `--muted` | `#ebe5d5` | Quiet surface and hover step |
| `--muted-foreground` | `#4a4838` | Secondary copy and metadata |
| `--highlight` | `#56bfa3` | Non-semantic Pastel Turquoise flourish |
| `--highlight-foreground` | `#000000` | Content on a turquoise fill |

### Dark mode

| Token | Value | Role |
|---|---:|---|
| `--background` | `#000000` | Near-black page background |
| `--foreground` | `#f5efe0` | Cream text, controls, and borders |
| `--card` | `#161616` | Raised surface through color step only |
| `--primary` | `#e2503f` | Lifted Swiss Red |
| `--muted` | `#1f1f1f` | Quiet surface and hover step |
| `--muted-foreground` | `#a8a696` | Secondary copy and metadata |
| `--border` | `#34322e` | Low-contrast repeated rules; structural borders use full `--foreground` |
| `--highlight` | `#63cbae` | Lifted Pastel Turquoise |
| `--highlight-foreground` | `#000000` | Constant ink on the light highlight |

### Accent rules

Red may carry meaning. It is reserved for primary and destructive actions, focus and invalid states, selective structural rules/borders, one structural block capped near 25% of the viewport, and deliberate emphasis inside the page's brand moment. It is not a default divider or decoration.

Turquoise carries no state meaning. Removing it must not change the user's understanding of income, expense, health, success, selection, or interactivity. It may support a genuine second chart series, identity flourish, decorative icon fill, underline, dot, low-opacity wash, secondary callout, or the governed accent transitions. It is not used for success, income, information, buttons at rest, tags, status pips, or selected controls.

Red and turquoise do not touch on one component except in the governed tri-part stripe or sequential accent-hover pattern.

### Financial meaning without dashboard colors

| Meaning | Primary encoding |
|---|---|
| Income | `INGRESO` label, plus sign, aligned amount |
| Expense | `GASTO` label, minus sign, aligned amount |
| Transfer | Directional label and arrow |
| Positive trend | Direction, plus sign, percentage, and weight |
| Negative trend | Direction, minus sign, percentage; red only when attention is warranted |
| Comparison | Position, labels, solid/dashed treatment, or ink/turquoise chart series |
| Selected state | Ink contrast or Swiss Red, never turquoise alone |

## 3. Typography

| Role | Typeface | Usage |
|---|---|---|
| Display | Space Mono through `font-display` | Page and section headings, brand moments |
| Mono | Space Mono | Data values, tags, navigation, labels, metadata |
| Sans | Space Grotesk | Body copy, forms, utility text, dense tables |
| Serif | Zilla Slab | Long-form editorial prose and pull quotes only; never routine UI |

- Financial figures use Space Mono with tabular numerals.
- Dense table descriptions use Space Grotesk; numeric columns use tabular figures.
- Navigation and metadata use uppercase mono labels, `text-xs`, and `tracking-[0.2em]`.
- Mono italic is reserved for annotations and figure captions.
- Interior pages use a compact brand moment such as `02 — MOVIMIENTOS`; the login retains the large identity treatment. That label names the domain the page belongs to, never the page itself: it sits directly above the title and repeating it there spends a line to say the same word twice. It must also differ from the page's first section heading, which usually carries the same index.

## 4. Geometry, spacing, and imagery

- Content is centered within a 1000–1200px work area where the task permits it. Data-heavy routes may exceed that deliberately.
- Default gutters are `px-6`, reduced responsibly at mobile widths.
- Routine borders are 1px `border-border`; dark surfaces then apply density-aware opacity: approximately 30% for repeated table rows, 50% for cards and table outlines, and 60% for table headers. Structural borders use `border-foreground`, and major rules may use 2px.
- `bg-card` over `bg-background` provides elevation. Shadows are prohibited.
- Most containers are square. A 0.5rem radius is exceptional rather than automatic.
- `rounded-full` is reserved for dot indicators.
- Section headings pair an uppercase mono label with a full-width neutral rule (`tri-section-heading`). One or two rules per page may use red.
- A subsection inside a surface that already carries its own border uses the same mono label without the rule (`tri-subheading`); field and group labels use `tri-label`.
- The Buenos Aires backdrop remains grayscale/duotone, visible through gutters and open regions, and muted behind work surfaces.

## 5. Component contract

### Buttons and surfaces

Buttons use uppercase mono labels, wide tracking, and explicit states. The supported roles are ghost, outlined, filled, destructive, and the governed accent transition. Disabled state uses `opacity-40`.

Surfaces use named roles: default bordered surface, quiet background step, governed accent surface, interactive surface, and stat plate. None uses shadow.

Badges divide into two kinds, and conflating them is what let raw colour in. A **taxonomy** badge names what something is — an account type, an asset type, a category — and its label already carries that, so it takes the neutral bordered treatment and no colour. A **severity** badge says how much attention something wants, and runs on a four-step scale through `getSeverityBadgeStyle`: neutral for a resting state, ink fill for success, a dashed ink outline for a warning, and a destructive fill for danger. The warning step is dashed rather than coloured because red stays reserved for the destructive and the genuinely urgent, and turquoise carries no state meaning; the contract already admits solid and dashed treatment as a non-chromatic carrier.

### Forms and feedback

Inputs, selects, checkboxes, switches, tabs, and date controls share consistent heights, square geometry, border strength, focus, invalid, disabled, and loading states. Dialogs use a muted overlay and bordered square surface. Alerts, toasts, errors, skeletons, and empty states use the same grammar. All visible and accessibility copy remains Spanish.

### Tables and lists

- Bold mono table headers with a 2px neutral bottom rule.
- 1px row dividers and no zebra striping.
- Right-aligned tabular numeric columns.
- No accent-colored table borders or list markers.
- Mobile layouts retain all critical values and actions through intentional scrolling or structured records.
- A dense table's column breakpoints follow its own container, not the viewport. The sidebar takes close to 300px, so a viewport-keyed breakpoint reveals secondary columns at precisely the width where they no longer fit. Mark the table wrapper `@container` and use `@`-prefixed variants.
- Order the columns so the ones that survive a narrow container come first: date, description, type, and amount are what a row has to say. Category and author are context and drop out early. The type label never drops, because it carries the income/expense distinction that colour alone must not.
- Below `@2xl` the transaction row stops being a row and becomes a structured record: the table, its body and each row drop the column model, and the cells are placed on a small grid — time and description on the first line, type, category and the amount on the second. This is the contract's structured-record option rather than its scrolling one, because six columns cannot fit a phone and column tuning alone leaves the amount off screen. Give the flexible track `minmax(0,1fr)` and the shrinking cells `min-w-0`, or their min-content floor pushes the amount back out of view.

### Icons

Lucide is the icon library. Icons are 16–20px, use `currentColor`, 1.5px strokes, square caps, and miter joins, applied to every Lucide glyph by the `svg.lucide` rule in `app/globals.css`. They augment labels rather than replace them.

An earlier draft named `geist-icons` as the target. That was dropped: 90 files import Lucide, the stroke rule already produces the geometry the contract asks for, and the swap would have been a very large mechanical diff for no visible change. Naming Lucide here retires the migration rather than carrying it as permanent debt.

### Charts

- Simple charts use accessible hand-rolled SVG. The sparkline is one: a bare polyline with no axes, interaction or legend, drawn in `components/ui/sparkline-chart.tsx` over the geometry in `lib/sparkline-geometry.ts`. Its segments are straight on purpose, because smoothing would invent values between two real measurements, and it carries `role="img"` with a text summary of the series — something the library output never exposed.
- Observable Plot is reserved for axes, scales, interaction, or series complexity that earns a library. The valuation and subscription-projection charts earn it: both have axes, tooltips and range or reference controls, and both stay on Recharts.
- Ink is primary; muted ink supplies context; red supplies selective emphasis; turquoise may carry one genuine secondary series. The subscription projection is that series: its monthly floor is ink and the occasional non-monthly renewal stacked above it is turquoise, which is the one place in the application where the governed highlight earns a semantic-adjacent role.
- Labels, line styles, markers, and text summaries supplement color.
- Recharts is removed only after every current behavior has a verified replacement.

## 6. Application shell

The sidebar uses the ledger-grid `HI` identity, grouped mono navigation, strong ink active states, and quiet environment/version metadata. User identity and session actions belong to the same composition.

The header leads with route index, title, and optional description. Primary page action is separated from secondary utilities; theme, privacy, notifications, date context, and route controls are grouped by importance.

| Width | Navigation behavior |
|---|---|
| Large desktop | Persistent rail and centered editorial work area |
| Laptop/notebook | Narrower rail and reduced masthead spacing |
| Tablet | Collapsible navigation panel |
| Mobile | Compact top bar and deliberate navigation drawer |

No protected route may depend on a fixed 256px sidebar or assume desktop width.

## 7. Page families

- **Dashboard and balances:** editorial financial summary with clear sections for position, movement, composition, upcoming obligations, and notable transactions.
- **Transactions and subscriptions:** operational density, compact actions, structured filters, explicit amount signs/labels, and mobile records retaining critical actions. The transaction query is tiered: free-text search and period lead, the detail filters sit in a labelled disclosure panel that reports how many are applied, and a summary line states the record count with one removable chip per active filter. The list groups by day, and each day heading carries the end-of-day balance of the accounts in scope, each currency stated separately rather than converted. That balance accumulates every transaction up to the date, not only the visible rows, so it stays a true account balance under any filter; the heading pins to the left of the horizontally scrolling table so it survives the scroll.
- **Accounts and assets:** structured account plates with fixed identity, balance, currency, ownership, and state positions; totals separated from positions.
- **Quotations and projections:** visible source/snapshot metadata, explicit assumptions, governed comparisons, and governed charts.
- **Settings, profile, and administration:** indexed sections, household-global and personal settings distinguished, destructive actions isolated.

## 8. Current-state inventory

Baseline measured on `main` after the `0.28.0` login release:

- 19 protected page routes.
- 57 shared files under `components/ui`.
- 108 application/component files importing Lucide.
- 3 concrete Recharts consumers plus the shared Recharts wrapper.
- 84 `font-serif` occurrences despite the current mapping to Space Mono.
- 107 `rounded-md`, 68 `rounded-lg`, and 1 `rounded-xl` occurrences.
- 44 shadow utility occurrences.
- 69 raw red background/text utility occurrences.
- 10 raw green/blue background/text utility occurrences.

These are migration indicators, not instructions for blind replacement. Each occurrence must be classified by role; financial meaning and component behavior take precedence over mechanical cleanup.

### Known structural mismatches

- The login is a deliberate composition while the authenticated application largely remains stock component-library assembly.
- The responsive shell migration completed Checkpoint 2 on 2026-09-15 after preview and authenticated responsive review.
- Chart tooltips still retain generic rounded and shadowed geometry, deferred to Phase 5 with their chart semantics. Protected-route surfaces are squared; the remaining stock geometry sits in the public `/about` and `/auth/sign-up-success` routes and in the shell notifications popover, none of which belong to a Phase 4 route family.
- Typography roles have collapsed together across headings, labels, and figures.
- Finance colors and raw error colors compete with the house palette.
- Pages commonly repeat `Header + padding + card grid` without editorial hierarchy.

## 9. Single-PR execution plan

The redesign lives on one branch and one draft pull request. Each phase ends in a coherent commit and Vercel preview checkpoint. The PR remains draft until the route set has been reviewed.

### Phase 0 — Audit and contract

- Maintain this document as the visual source of truth.
- Complete component, route, state, icon, chart, and responsive inventories.
- Map every legacy visual role to its Tri-Swiss replacement.

**Checkpoint:** documentation and migration-map review.

### Phase 1 — Foundation

**Status:** approved at Checkpoint 1 on 2026-09-15 after token, typography, dark-border, icon, focus, and component-sample review.

- Install exact tokens and Space typography roles.
- Add `font-display`, correct `font-serif`, and enable tabular figures.
- Establish border, radius, focus, icon, backdrop, and accent rules.
- Build a representative component sample in both themes.

**Checkpoint 1:** login and component sample in light and dark.

### Phase 2 — Responsive shell

**Status:** approved at Checkpoint 2 on 2026-09-15 after preview, authenticated route, and responsive review.

- Redesign identity, sidebar, header, utilities, user controls, and mobile navigation as one composition.
- Preserve the existing layout-level authentication architecture.

**Checkpoint 2:** dashboard shell, one dense route, one form route, notebook width, and mobile navigation.

### Phase 3 — Shared primitives

**Status:** implementation, local review, and the shared-primitives closeout are complete. Lux directed work to proceed to Phase 4 after the Checkpoint 3 preview review.

- Align surfaces, controls, dialogs, feedback, tables, menus, tabs, and badges.
- Preserve Radix behavior and accessibility while replacing visible shadcn defaults.
- Keep functional circles for switches, radios, sliders, avatars, and indicators; square structural surfaces and controls by default.
- Defer chart-tooltip geometry to Phase 5 so chart semantics and presentation migrate together.

**Checkpoint 3:** transaction, account, and settings flows.

### Phase 4 — Page compositions

**Status:** in progress on the same draft PR. The first route-family pass established indexed section hierarchy and removed page-local stock geometry from the page shells. A second pass squared the settings, administration, and quotation component interiors those shells render, and corrected four usability defects the authenticated review exposed: a viewport-height empty state stranded under an indexed heading, a self-clipping system select, and three `/cotizaciones` action clusters that overflowed the mobile viewport outside any scroll container. The tablet and notebook band was then swept across six route families at 768px and 1024px without page-level overflow, and both detail routes were reviewed: `/activos/[id]` gained the indexed section hierarchy every other route already had, and the account type label was moved out of a client module after a Server Component import left it resolving to the raw database value. Populated-data density is the last item before Checkpoint 4 approval, and needs real data rather than fixtures.

- Recompose dashboard/balances, transactions/subscriptions, accounts/assets, quotations/projections, and settings/profile/admin.
- Keep behavior unchanged unless visual migration exposes a usability defect that is explicitly recorded.

**Checkpoint 4:** route-by-route hierarchy, density, responsive, and legacy-style inspection.

### Phase 5 — Charts and finance semantics

**Status:** complete, pending Checkpoint 5. The colour inventory below is resolved, the chart tooltip geometry held back from Phase 3 is migrated, and the sparkline is now hand-rolled accessible SVG. Recharts stays for the two charts that earn it.

- State the question answered by each chart.
- Replace simple Recharts views with accessible SVG; use Observable Plot only where warranted.
- Replace color-dependent meaning with labels, signs, alignment, patterns, and summaries.
- Migrate the chart tooltip geometry held back from Phase 3, in `components/ui/chart.tsx` and the two Recharts consumers, so presentation moves with the chart semantics it belongs to.

#### Inherited colour inventory

The audit after Phase 4 left the remaining raw colour concentrated in the sites below. They are listed because they are colour decisions, not geometry, and belong with the finance semantics rather than with page composition. They do not all resolve the same way: the first group encodes meaning and must express it through labels, signs, alignment, or ordering instead, while the second carries identity chosen by a person or owned by a third party, where removing the colour would discard real information rather than clarify it.

Colour that carries meaning, and must stop being the only carrier:

| Site | Sites | Encodes |
|---|---:|---|
| `lib/utils.ts` | 17 | Status, type, and account badge taxonomy |
| `components/activos/constants.ts` | 6 | Asset-type badges |
| `components/balance/annual-balance-table.tsx` | 7 | The expense block's red field |
| `components/configuracion/settings-data.tsx` | 3 | Health indicators |
| `components/proyecciones/projected-kpi-cards.tsx`, `components/transactions/transaction-form.tsx` | 2 | Unconfirmed projections |
| `components/suscripciones/subscription-projection-chart.tsx` | 4 | Chart series and its legend |

Colour that is data rather than design, and is expected to survive:

| Site | Sites | Owns |
|---|---:|---|
| `components/perfil/profile-form.tsx`, `components/ui/user-avatar-badge.tsx` | ~30 | Avatar colours each member picks |
| `app/(dashboard)/page.tsx` crypto map | 11 | Third-party coin brand identity |
| `components/configuracion/settings-permissions.tsx`, `components/cuentas/account-form.tsx`, `components/activos/cartera-form.tsx` | 4 | Stored per-record colour |

**Checkpoint 5:** chart-heavy routes in both themes and at narrow widths, plus the badge families that carried meaning through colour.

### Phase 6 — Consistency and accessibility

**Status:** complete, pending Checkpoint 6. The sweep is clean, the unauthenticated surfaces are migrated, and the component sample is now linked.

- Sweep for shadows, unjustified radii, raw colors, old marks, incorrect font roles, missing tabular figures, semantic turquoise, inaccessible icon actions, English labels, and desktop-only widths. Every one of those now reports zero across `app` and `components`, the sample route aside.
- Verify populated, empty, loading, error, disabled, and destructive states.
- Migrate the unauthenticated surfaces — done. `/about` and `/auth/sign-up-success` sat outside every Phase 4 route family, which covers protected routes only, so no earlier phase owned them.
- `/admin/sistema/tri-swiss` is kept and linked as **Diseño** in the administration navigation, rather than removed. A live sample of tokens, type roles and control states rendered on the real stack is worth more when adding or reviewing a component than the same thing in a screenshot, and linking it turns an unreachable route into something that earns its place. Its copy no longer frames it as pre-redesign scaffolding. Note that `/admin/sistema` is a prefix of its path, so the navigation resolves the active entry by longest match rather than by `startsWith`.

Scanning for an unnamed icon button needs a real parse of the JSX tag, not a regular expression: an arrow function in an attribute contains `>`, which truncates a naive match before it reaches the `aria-label` and reports a false positive.

**Checkpoint 6:** final light/dark/system and desktop/laptop/tablet/mobile preview review.

### Phase 7 — Dashboard composition

Opened after Checkpoint 6 on a review of the dashboard against real data, which the earlier phases never had.

**Status:** the three cards and the milestones feed are done; Checkpoint 7 is a review against real data.

- Rework the three cards under the net-worth plate so each answers one question and the figures carry weight proportional to how much they are used.
- `Saldo actual` promotes the previous month's close and the USD figures, which sit at ten pixels today, and drops its `Mes actual` line. That line recomputes the same expression as `Balance del mes` — `income − expense − transfer_deducting`, read from the same `currentMonthTotals` — so the month net is printed twice on one screen, once as a hero and once as an aside. The previous month's close, by contrast, appears nowhere else and is the number that loses most from its current size.
- Make the projection chips real controls rather than a read-out of the configuration. Toggling one recomputes the card, and the choice is **per user**: `getSetting` already resolves a personal override before the household value, so the administration tab keeps setting the household default while each member can depart from it. The dashboard currently calls `getGlobalSetting` for these keys, which is what bypasses that. `lib/projections.ts` is pure, so the recomputation needs no round-trip.
- Section 03 now carries a real feed. `getUpcomingMilestones` gathers subscription renewals, programmed transactions, dual-investment settlements and the Veraz check into one date-ordered list, over `lib/upcoming-milestones.ts`, which holds the ordering, the window and the proximity buckets as pure functions. It is deliberately not the notification aggregator: notifications say what needs attention now, this says what is coming whether or not it needs anything. Sources store their dates in two shapes — date-only and timestamp — so each is reduced to its day in the reader's timezone before sorting, or a renewal at 22:00 lands on the wrong day. Overdue items stay in the list, since being overdue is the reason to show them.

**Checkpoint 7:** the dashboard against real data, in both themes and across widths.

## 10. Commit and release strategy

Planned sequence inside the one PR:

1. `docs: define the Home Intelligence Tri-Swiss contract`
2. `feat: establish Tri-Swiss tokens and typography`
3. `feat: redesign the responsive application shell`
4. `refactor: align shared UI primitives with Tri-Swiss`
5. `feat: recompose dashboard and balance views`
6. `feat: recompose transaction and subscription views`
7. `feat: recompose account and investment views`
8. `feat: recompose quotation and projection views`
9. `feat: recompose settings profile and admin views`
10. `refactor: align financial charts with Tri-Swiss`
11. `fix: resolve responsive and accessibility inconsistencies`
12. `chore: prepare the 0.29.0 redesign release`

The `0.29.0` metadata is prepared before opening the draft PR so the preview reports the intended feature version. Visual feedback remains within the same release and PR.

## 11. Verification gates

During implementation:

- `pnpm typecheck` after every TypeScript component batch.
- Focused tests after behavior-bearing changes.
- `pnpm lint` regularly; it includes the date guard but does not type-check.
- `pnpm build` before major preview checkpoints.
- Browser-console and responsive inspection.

Before marking the PR ready:

- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm build`
- authenticated browser pass over every protected route;
- keyboard and visible-focus pass;
- light, dark, and system-theme inspection;
- desktop, laptop, tablet, and mobile inspection;
- `APP_VERSION`, `package.json`, both changelogs, and `JOURNAL.md` synchronized for `0.29.0`.

Passing automated checks does not constitute visual approval. The preview and Lux's route-by-route review are the acceptance gate.

## 12. Prohibited drift

- No success green or info blue.
- No semantic turquoise.
- No shadows or raw colors in markup.
- No stock component-library appearance.
- No rounded containers by habit.
- No accent-colored table borders or list markers.
- No color-only financial meaning.
- No icon-only action without an accessible Spanish label.
- No full-color decorative imagery.
- No page-specific visual dialect outside this contract.

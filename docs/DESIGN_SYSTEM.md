# Home Intelligence — Tri-Swiss Design System

The product's visual contract: the rules that decide what a component looks
like. The source language is Lux Solari's Tri-Swiss house system, using its
**Space** typography flavour.

> **What used to be here.** Through 0.29.0 this document also carried the
> migration that implemented the contract — a current-state inventory measured
> against 0.28.0, seven phases with dated checkpoints, a planned commit
> sequence, and verification gates. That redesign shipped and every checkpoint
> passed, so the plan now describes work nobody can do again. It was removed in
> 0.31.1 and lives in git history, which is where a record whose value is
> historical belongs.
>
> `/admin/sistema/tri-swiss`, the live component sample, was removed in the
> same change. It was worth having while the redesign was in flight, but it
> shipped to every household instance and to the public demo to serve
> development only. What it demonstrated is written down below.

## 1. Product direction

Home Intelligence must speak one visual language across authentication, navigation, financial summaries, dense tables, forms, administration, and responsive layouts. The login identity introduced in `0.28.0` is the reference plate. Authenticated screens use the same grammar in a quieter, denser register.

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

## 8. Prohibited drift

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

# Design System — Duotone Swiss

Extracted from lolsage. Apply this spec to replicate the visual language on any stack.

---

## Philosophy

**Duotone strict.** Two functional colors — ink and cream — and one accent. No success
green. No info blue. No second accent. Win/loss, active/inactive, emphasis — all
differentiated by typography weight, spacing, and contrast. Never by adding a color.

**Swiss-minimalist.** Borders are visible. Whitespace is generous. Labels are uppercase
monospace with wide tracking. Everything either earns its presence or is removed.

---

## Palette

### Light mode

| Token | Hex | Role |
|-------|-----|------|
| `--background` | `#f5efe0` | Page background — warm cream |
| `--foreground` | `#0a0a0a` | Body text, active controls |
| `--card` | `#faf6ec` | Elevated surface — card, popover |
| `--card-foreground` | `#0a0a0a` | Text on card surfaces |
| `--primary` | `#8b2e2e` | Blood red — accent, destructive, ring |
| `--primary-foreground` | `#f5efe0` | Text on primary |
| `--secondary` | `#0a0a0a` | Secondary action background |
| `--secondary-foreground` | `#f5efe0` | Text on secondary |
| `--muted` | `#ebe5d5` | Subtle backgrounds (hover states, code blocks) |
| `--muted-foreground` | `#4a4a48` | Subdued labels, metadata, placeholders |
| `--border` | `#0a0a0a` | All borders — full ink for structural clarity |
| `--input` | `#faf6ec` | Input field background |
| `--ring` | `#8b2e2e` | Focus ring |

### Dark mode

| Token | Hex | Role |
|-------|-----|------|
| `--background` | `#0a0a0a` | Near-black |
| `--foreground` | `#f5efe0` | Cream text |
| `--card` | `#161616` | Slightly lifted surface |
| `--card-foreground` | `#f5efe0` | — |
| `--primary` | `#c04545` | Red lifted for dark contrast |
| `--primary-foreground` | `#f5efe0` | — |
| `--secondary` | `#f5efe0` | Inverted |
| `--secondary-foreground` | `#0a0a0a` | — |
| `--muted` | `#1f1f1f` | Subtle dark surface |
| `--muted-foreground` | `#a8a8a0` | Warm grey — readable but recessed |
| `--border` | `#f5efe0` | Full cream — maintains structural clarity |
| `--input` | `#161616` | — |
| `--ring` | `#c04545` | — |

Dark mode is activated by the `.dark` class on `<html>`. In Tailwind 4:

```css
@custom-variant dark (&:is(.dark *));
```

Toggle with JS:
```js
document.documentElement.classList.toggle("dark", isDark);
```

Persist to `localStorage` under a `theme` key.

---

## Typography

Two fonts, strictly separated by function.

| Font | Use | Source |
|------|-----|--------|
| **Space Grotesk** | Body copy, UI labels, prose | Google Fonts |
| **Space Mono** | Headings, display, data values, tags, nav | Google Fonts |

```html
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet" />
```

### Heading scale (Space Mono, weight 700)

| Tag | Size | Letter-spacing | Line-height |
|-----|------|---------------|-------------|
| h1 | 3rem | −0.02em | 1.1 |
| h2 | 2.25rem | −0.02em | 1.15 |
| h3 | 1.875rem | −0.01em | 1.2 |
| h4 | 1.5rem | 0 | 1.3 |
| h5 | 1.25rem | 0 | 1.3 |
| h6 | 1.125rem | 0 | 1.3 |

### Body

- **Font:** Space Grotesk, 1rem / 16px base
- **Line-height:** 1.65 for paragraphs
- **Features:** `kern`, `liga`, `calt` on; antialiased

### Label pattern (used pervasively for nav, metadata, section headers)

```
font-family: Space Mono
font-size: 0.75rem (text-xs)
font-weight: 400 or 700 (active state)
text-transform: uppercase
letter-spacing: 0.2em
color: --muted-foreground (inactive) / --foreground (active)
```

---

## Spacing & Layout

- **Max content width:** 1000–1200px centered, `px-6` gutters
- **Section headers:** uppercase mono label + full-width `<hr>` rule beside it (`flex items-baseline gap-3`)
- **Radius:** restrained — `0.5rem` base, rarely used. Most borders are square.
- **Border style:** 1px solid `--border` everywhere. No shadows. Elevation via background color shift (`--card` vs `--background`).

---

## Component Patterns

### Buttons

Three variants, all font-mono uppercase tracking-[0.2em] text-xs.

**Ghost/nav button** (most common):
```
text-muted-foreground hover:text-foreground
transition-colors, no border
```

**Outlined button**:
```
border border-foreground px-4 py-2
hover: bg-foreground text-background
```

**Filled button** (primary action, rare):
```
border border-foreground bg-foreground px-4 py-2 text-background
hover: bg-foreground/90
```

**Disabled state** — `opacity-40`, never color change.

### Tags / Pills

Small inline badges. All font-mono, `text-[0.65rem]`, `px-2 py-0.5`, `uppercase tracking-[0.12em]`.

- **Neutral:** plain text, `text-muted-foreground`
- **Signal (latest / highlight):** `bg-foreground text-background`
- **Outlined card pill:** `border border-dashed border-foreground/50 text-foreground/80` with a 4px dot prefix
- **Saved pill:** `border border-foreground/30 text-foreground/50` with a 4px dot prefix

### Section divider

```jsx
<div className="mb-4 flex items-baseline gap-3">
  <h5>Section title</h5>
  <span className="h-px flex-1 bg-border" />
</div>
```

### Status pips (source indicators)

```
inline-flex items-center gap-1.5
font-mono text-xs uppercase tracking-[0.15em]
dot: h-1.5 w-1.5 rounded-full
  connected: bg-foreground
  warning: bg-primary
  loading: bg-muted-foreground/30 animate-pulse
  disconnected: bg-foreground/25
```

### Modal overlay

```
fixed inset-0 z-50 flex items-center justify-center bg-background/80 px-6
inner: w-full max-w-[560px] border border-foreground bg-background p-6 font-mono text-sm
```

### Toggle controls (theme, language)

```jsx
<div className="flex items-baseline gap-1.5 font-mono text-xs uppercase tracking-[0.2em]">
  <button className={active ? "text-foreground" : "text-muted-foreground hover:text-foreground"}>
    Option A
  </button>
  <span className="text-muted-foreground/40">·</span>
  <button className={active ? "text-muted-foreground hover:text-foreground" : "text-foreground"}>
    Option B
  </button>
</div>
```

---

## SVG Charts

All graphs are hand-rolled SVG. No chart library. Palette: foreground/muted/primary only.

- **Timeline strip:** horizontal event bar, kills/deaths/assists as dots, objectives as tick marks
- **Differential line:** gold/xp delta over time, zero-crossing fill (foreground above, primary below)
- **CS curve:** solid + dashed lines (player vs opponent)
- **Damage share bars:** horizontal stacked bars, player slice outlined with a ring

SVG sizing: fixed height, `width="100%"`, `viewBox` driven by data range. No responsive lib needed.

---

## Do Not

- **No success green.** Win states use `font-bold text-foreground`, not a green tint.
- **No second accent color.** If you feel the need for blue/yellow/green — use weight, size, or layout instead.
- **No shadows.** Depth comes from border presence and background-color steps.
- **No Recharts / chart.js / victory.** SVG only; chart libs have aesthetic opinions that fight the palette.
- **No rounded-full on containers.** Pill shape is reserved for the dot indicators only.
- **No emoji** in UI text unless the user explicitly requests it.

---

## Tailwind 4 Setup

```css
@import "tailwindcss";

@custom-variant dark (&:is(.dark *));

:root {
  --background: #f5efe0;
  --foreground: #0a0a0a;
  --card: #faf6ec;
  --card-foreground: #0a0a0a;
  --primary: #8b2e2e;
  --primary-foreground: #f5efe0;
  --secondary: #0a0a0a;
  --secondary-foreground: #f5efe0;
  --muted: #ebe5d5;
  --muted-foreground: #4a4a48;
  --border: #0a0a0a;
  --input: #faf6ec;
  --ring: #8b2e2e;
  --radius: 0.5rem;
}

.dark {
  --background: #0a0a0a;
  --foreground: #f5efe0;
  --card: #161616;
  --card-foreground: #f5efe0;
  --primary: #c04545;
  --primary-foreground: #f5efe0;
  --secondary: #f5efe0;
  --secondary-foreground: #0a0a0a;
  --muted: #1f1f1f;
  --muted-foreground: #a8a8a0;
  --border: #f5efe0;
  --input: #161616;
  --ring: #c04545;
}

@theme inline {
  --font-sans: "Space Grotesk", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "Space Mono", ui-monospace, monospace;

  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);

  --radius-sm: calc(var(--radius) - 2px);
  --radius-md: var(--radius);
  --radius-lg: calc(var(--radius) + 2px);
}
```

For other frameworks (non-Tailwind), the same tokens work as plain CSS custom properties consumed by utility classes or component styles directly.

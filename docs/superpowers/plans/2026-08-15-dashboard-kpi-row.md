# Dashboard KPI Row Two-Tier Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the six-column dashboard KPI grid with a two-tier layout, merging the two algebraically-complementary projection cards into one.

**Architecture:** Tier 1 is three cards (`1.5fr 1fr 1fr`) — Saldo Actual, Balance del mes, Proyección de cierre. Tier 2 is a single card holding a two-up Ingresos│Gastos strip. All display logic that can be expressed as pure functions (split-bar geometry, overspend clamping, config chip derivation) is extracted to `lib/` where the existing vitest setup can test it; the components themselves are presentational.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS v4, shadcn/ui, Vitest.

**Task order:** 0 branch → 1 pure helpers (TDD) → 2 `ProjectionCard` → 3 `MetricStrip` → 4 `SaldoActualCard` typography → 5 `KPICard` reduction + composition (atomic, the first visible change) → 6 browser verification → 7 version bump.

## Global Constraints

- **No changes to projection math.** `lib/projections.ts` and the computation block in `app/(dashboard)/page.tsx` are untouched. `KPICardsProps.data` keeps its exact current shape.
- **Comments in Spanish** (team language, per CLAUDE.md).
- **No `any` types.** Use types from `lib/types.ts` or define explicit local interfaces.
- **Files:** kebab-case. **Components:** PascalCase. **Functions:** camelCase.
- **Semantic Tailwind tokens only** — `bg-card`, `text-muted-foreground`, `border-border`, `text-income`, `text-expense`, `bg-income`, `bg-expense`. Never hardcoded hex.
- **Every currency and percentage value keeps its `privacy-sensitive` class.** Privacy mode blurs via `[data-privacy-mode="on"]`; dropping the class silently breaks it.
- **Percentage formatting stays `.toFixed(2)` + `%`**, matching current output (`34.97%`). Do not switch to `Intl.NumberFormat` — that is an unrelated change.
- **Test files live at `lib/**/*.test.ts`.** The vitest environment is `node`; there is no DOM. Do not attempt to render React in a test.
- **Run `pnpm typecheck` before every commit that touches a `.ts`/`.tsx` file.** `pnpm lint` is `eslint . && pnpm lint:dates` and does no type checking. `pnpm typecheck` passes clean on the tree this plan starts from, so any error it reports is yours.
- Run `pnpm lint` and `pnpm test` before every commit.

---

### Task 0: Branch

This work is unrelated to `fix/activos-dialog-keydown-and-derived-amounts`, which is the branch the spec and plan were committed on.

**Files:** none

- [ ] **Step 1: Branch from main and bring the docs along**

```bash
git checkout main
git pull
git checkout -b feat/dashboard-kpi-row-tiers
git cherry-pick 663caf4 d257c36 a1aac6a b36105a 5672b8a
```

The five commits, in order:

| Commit | What |
|---|---|
| `663caf4` | design spec |
| `d257c36` | this plan |
| `a1aac6a` | plan revisions after audit |
| `b36105a` | remove `ignoreBuildErrors`, add `pnpm typecheck`, correct CLAUDE.md |
| `5672b8a` | ignore `.DS_Store` and `.pnpm-store` |

They were authored on `fix/activos-dialog-keydown-and-derived-amounts`, which carries 18 unrelated commits. Branching from `main` and cherry-picking keeps this PR to its own work.

`b36105a` is a prerequisite, not a nicety — every verification step in this plan calls `pnpm typecheck`, which does not exist as a script before that commit.

- [ ] **Step 2: Confirm a clean starting point**

Run: `git status && pnpm typecheck && pnpm test`
Expected: working tree clean apart from untracked files that predate this work (`.DS_Store`, `.pnpm-store/`), `tsc` reports no errors, tests pass.

If `tsc` reports errors here, stop — the baseline is not clean and this plan's type gate is unusable until that is resolved.

---

### Task 1: Projection display logic (pure functions)

The only genuinely testable logic in this rework. Extracted so the component stays presentational.

**Files:**
- Create: `lib/kpi-projection-display.ts`
- Test: `lib/kpi-projection-display.test.ts`

**Interfaces:**
- Consumes: `ProjectionModel` from `lib/projections.ts`
- Produces: `resolveProjectionSplit(input: ProjectionSplitInput): ProjectionSplit` and `buildProjectionConfigChips(model, includesTransfers, includesScheduledExpenses): ProjectionChip[]`, plus the `ProjectionSplit`, `ProjectionSplitInput`, and `ProjectionChip` types. Task 2 consumes all of these.

- [ ] **Step 1: Write the failing tests**

Create `lib/kpi-projection-display.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { buildProjectionConfigChips, resolveProjectionSplit } from "./kpi-projection-display"

describe("resolveProjectionSplit", () => {
  it("divide la barra segun la tasa de ahorro en un mes normal", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 34.97,
      expenseRate: 65.03,
      savingsAmount: 1_432_000,
      expenseAmount: 2_664_000,
    })

    expect(split.mode).toBe("ratio")
    expect(split.savingsBarWidth).toBeCloseTo(34.97)
    expect(split.expenseBarWidth).toBeCloseTo(65.03)
  })

  it("las dos porciones de la barra siempre suman 100", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 12.5,
      expenseRate: 87.5,
      savingsAmount: 100,
      expenseAmount: 700,
    })

    expect(split.savingsBarWidth + split.expenseBarWidth).toBeCloseTo(100)
  })

  it("clampea la barra a 100% gasto cuando se gasta de mas", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: -12.4,
      expenseRate: 112.4,
      savingsAmount: -124_000,
      expenseAmount: 1_124_000,
    })

    expect(split.mode).toBe("ratio")
    expect(split.savingsBarWidth).toBe(0)
    expect(split.expenseBarWidth).toBe(100)
  })

  it("conserva los porcentajes reales sin clampear para las etiquetas", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: -12.4,
      expenseRate: 112.4,
      savingsAmount: -124_000,
      expenseAmount: 1_124_000,
    })

    expect(split.savingsPercent).toBeCloseTo(-12.4)
    expect(split.expensePercent).toBeCloseTo(112.4)
  })

  it("clampea la barra a 100% ahorro cuando los gastos son negativos", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 130,
      expenseRate: -30,
      savingsAmount: 1_300,
      expenseAmount: -300,
    })

    expect(split.savingsBarWidth).toBe(100)
    expect(split.expenseBarWidth).toBe(0)
  })

  it("cambia a modo montos cuando la proyeccion es degenerada", () => {
    const split = resolveProjectionSplit({
      isDegenerate: true,
      savingsRate: 0,
      expenseRate: 0,
      savingsAmount: -5_000,
      expenseAmount: 5_000,
    })

    expect(split.mode).toBe("amounts")
    expect(split.savingsBarWidth).toBe(0)
    expect(split.expenseBarWidth).toBe(0)
    expect(split.savingsAmount).toBe(-5_000)
    expect(split.expenseAmount).toBe(5_000)
  })

  it("resuelve cada fila de forma independiente: proyectado y a la fecha pueden diferir", () => {
    // Caso real a principio de mes: todavia no entro el sueldo, asi que lo real
    // es degenerado, pero la proyeccion ya tiene sentido.
    const projected = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 30,
      expenseRate: 70,
      savingsAmount: 300,
      expenseAmount: 700,
    })
    const actual = resolveProjectionSplit({
      isDegenerate: true,
      savingsRate: 0,
      expenseRate: 0,
      savingsAmount: -900,
      expenseAmount: 900,
    })

    expect(projected.mode).toBe("ratio")
    expect(actual.mode).toBe("amounts")
  })
})

describe("buildProjectionConfigChips", () => {
  it("arma los tres chips para el modelo de extrapolacion", () => {
    const chips = buildProjectionConfigChips("prorated_current", true, true)

    expect(chips.map((chip) => chip.label)).toEqual([
      "EXTRAPOLACIÓN",
      "+TRANSF",
      "+PROGRAM",
    ])
  })

  it("marca la exclusion de transferencias y programados", () => {
    const chips = buildProjectionConfigChips("last_month", false, false)

    expect(chips.map((chip) => chip.label)).toEqual([
      "MES ANTERIOR",
      "SIN TRANSF",
      "SIN PROGRAM",
    ])
  })

  it("omite el chip de programados cuando no hay proyeccion", () => {
    const chips = buildProjectionConfigChips("actual_to_date", true, true)

    expect(chips.map((chip) => chip.label)).toEqual(["SIN PROYECCIÓN", "+TRANSF"])
    expect(chips.some((chip) => chip.key === "scheduled")).toBe(false)
  })

  it("devuelve claves estables para usar como React key", () => {
    const chips = buildProjectionConfigChips("prorated_current", true, true)

    expect(chips.map((chip) => chip.key)).toEqual(["model", "transfers", "scheduled"])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run lib/kpi-projection-display.test.ts`
Expected: FAIL — `Failed to resolve import "./kpi-projection-display"`

- [ ] **Step 3: Write the implementation**

Create `lib/kpi-projection-display.ts`:

```ts
import type { ProjectionModel } from "./projections"

// Modo de presentación de la proyección: "ratio" dibuja la barra dividida,
// "amounts" muestra montos en pesos cuando no hay un 100% con sentido.
export type ProjectionSplitMode = "ratio" | "amounts"

export interface ProjectionSplitInput {
  isDegenerate: boolean
  savingsRate: number
  expenseRate: number
  savingsAmount: number
  expenseAmount: number
}

export interface ProjectionSplit {
  mode: ProjectionSplitMode
  // Porcentajes reales, sin clampear: las etiquetas muestran la cifra verdadera
  // (puede ser negativa al gastar de más, o mayor a 100).
  savingsPercent: number
  expensePercent: number
  // Anchos de la barra, clampeados a 0..100 y garantizados a sumar 100 en modo ratio.
  savingsBarWidth: number
  expenseBarWidth: number
  savingsAmount: number
  expenseAmount: number
}

export interface ProjectionChip {
  key: string
  label: string
}

const projectionModelChipLabel: Record<ProjectionModel, string> = {
  prorated_current: "EXTRAPOLACIÓN",
  actual_to_date: "SIN PROYECCIÓN",
  last_month: "MES ANTERIOR",
}

function clampPercent(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(Math.max(value, 0), 100)
}

export function resolveProjectionSplit(input: ProjectionSplitInput): ProjectionSplit {
  const base = {
    savingsPercent: input.savingsRate,
    expensePercent: input.expenseRate,
    savingsAmount: input.savingsAmount,
    expenseAmount: input.expenseAmount,
  }

  // Sin un ingreso proyectado con sentido no hay un 100% para dividir.
  if (input.isDegenerate) {
    return { ...base, mode: "amounts", savingsBarWidth: 0, expenseBarWidth: 0 }
  }

  // La barra se deriva solo de la tasa de ahorro: al ser complementarias por
  // construcción, derivar el gasto como el resto garantiza que sumen 100.
  const savingsBarWidth = clampPercent(input.savingsRate)

  return {
    ...base,
    mode: "ratio",
    savingsBarWidth,
    expenseBarWidth: 100 - savingsBarWidth,
  }
}

export function buildProjectionConfigChips(
  model: ProjectionModel,
  includesTransfers: boolean,
  includesScheduledExpenses: boolean,
): ProjectionChip[] {
  const chips: ProjectionChip[] = [
    { key: "model", label: projectionModelChipLabel[model] },
    { key: "transfers", label: includesTransfers ? "+TRANSF" : "SIN TRANSF" },
  ]

  // Sin proyección no hay gastos programados futuros que sumar.
  if (model !== "actual_to_date") {
    chips.push({ key: "scheduled", label: includesScheduledExpenses ? "+PROGRAM" : "SIN PROGRAM" })
  }

  return chips
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run lib/kpi-projection-display.test.ts`
Expected: PASS — 11 tests

- [ ] **Step 5: Run the full suite, typecheck and lint**

Run: `pnpm test && pnpm typecheck && pnpm lint`
Expected: all pass, no new lint errors

- [ ] **Step 6: Commit**

```bash
git add lib/kpi-projection-display.ts lib/kpi-projection-display.test.ts
git commit -m "feat: add projection split and config chip display helpers"
```

---

### Task 2: ProjectionCard component

**Files:**
- Create: `components/dashboard/projection-card.tsx`

**Interfaces:**
- Consumes: `resolveProjectionSplit`, `buildProjectionConfigChips`, `ProjectionSplit` from Task 1; `Card`/`CardContent` from `@/components/ui/card`; `Tooltip`/`TooltipContent`/`TooltipTrigger` from `@/components/ui/tooltip`; `cn` from `@/lib/utils`.
- Produces: `ProjectionCard` (default-exported as a named export `ProjectionCard`) accepting `ProjectionCardProps`. Task 5 renders it.

- [ ] **Step 1: Create the component**

Create `components/dashboard/projection-card.tsx`:

```tsx
import { TrendingDown, CircleHelp } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import {
  buildProjectionConfigChips,
  resolveProjectionSplit,
  type ProjectionSplit,
} from "@/lib/kpi-projection-display"
import type { ProjectionModel } from "@/lib/projections"

interface ProjectionCardProps {
  projectionModel: ProjectionModel
  projectionIncludesTransfers: boolean
  projectionIncludesScheduledExpenses: boolean
  projectedIsDegenerate: boolean
  actualIsDegenerate: boolean
  savingsRateProjected: number
  projectedExpenseRate: number
  savingsRateActual: number
  currentExpenseRate: number
  projectedSavingsAmount: number
  projectedExpenses: number
  actualSavingsAmount: number
  actualExpensesForProjection: number
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)

const formatPercent = (value: number) => `${value.toFixed(2)}%`

// Barra dividida ahorro/gasto. En modo "amounts" no hay 100% que dividir,
// así que se muestran los montos en pesos en su lugar.
function SplitBar({ split, height }: { split: ProjectionSplit; height: "thick" | "thin" }) {
  if (split.mode === "amounts") {
    return (
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="privacy-sensitive font-mono text-income">
          {formatCurrency(split.savingsAmount)}
        </span>
        <span className="privacy-sensitive font-mono text-expense">
          {formatCurrency(split.expenseAmount)}
        </span>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "flex w-full overflow-hidden rounded-sm bg-muted",
        height === "thick" ? "h-2" : "h-1",
      )}
      role="presentation"
    >
      <div className="bg-income" style={{ width: `${split.savingsBarWidth}%` }} />
      <div className="bg-expense" style={{ width: `${split.expenseBarWidth}%` }} />
    </div>
  )
}

export function ProjectionCard({
  projectionModel,
  projectionIncludesTransfers,
  projectionIncludesScheduledExpenses,
  projectedIsDegenerate,
  actualIsDegenerate,
  savingsRateProjected,
  projectedExpenseRate,
  savingsRateActual,
  currentExpenseRate,
  projectedSavingsAmount,
  projectedExpenses,
  actualSavingsAmount,
  actualExpensesForProjection,
}: ProjectionCardProps) {
  const projectedSplit = resolveProjectionSplit({
    isDegenerate: projectedIsDegenerate,
    savingsRate: savingsRateProjected,
    expenseRate: projectedExpenseRate,
    savingsAmount: projectedSavingsAmount,
    expenseAmount: projectedExpenses,
  })

  const actualSplit = resolveProjectionSplit({
    isDegenerate: actualIsDegenerate,
    savingsRate: savingsRateActual,
    expenseRate: currentExpenseRate,
    savingsAmount: actualSavingsAmount,
    expenseAmount: actualExpensesForProjection,
  })

  const chips = buildProjectionConfigChips(
    projectionModel,
    projectionIncludesTransfers,
    projectionIncludesScheduledExpenses,
  )

  const tooltipText = `Estimación de cierre de mes: ahorro e ingreso proyectados contra gasto proyectado. Para esta proyección, ${
    projectionIncludesTransfers
      ? "se incluyen todas las transferencias que impactan balance excepto a ahorros"
      : "no se incluyen transferencias"
  }. La barra fina muestra el mismo reparto con los valores reales a la fecha. Cuando el ingreso proyectado es insuficiente para expresar un porcentaje con sentido, se muestran los montos en pesos en su lugar.`

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span className="leading-tight">Proyección de cierre</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label="Info" className="inline-flex">
                    <CircleHelp className="h-3 w-3 text-muted-foreground/80" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
                  {tooltipText}
                </TooltipContent>
              </Tooltip>
            </div>

            <div className="space-y-1.5">
              <SplitBar split={projectedSplit} height="thick" />
              {projectedSplit.mode === "ratio" && (
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn(
                      "privacy-sensitive font-serif text-2xl font-bold tracking-tight [font-variant-numeric:tabular-nums] whitespace-nowrap",
                      // Al gastar de mas la tasa de ahorro es negativa: la etiqueta
                      // tiene que leerse en rojo, no en verde.
                      projectedSplit.savingsPercent < 0 ? "text-expense" : "text-income",
                    )}
                  >
                    {formatPercent(projectedSplit.savingsPercent)}
                  </span>
                  <span className="privacy-sensitive font-mono text-sm text-expense [font-variant-numeric:tabular-nums] whitespace-nowrap">
                    {formatPercent(projectedSplit.expensePercent)}
                  </span>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-2 text-[10px] uppercase tracking-wide text-muted-foreground">
                <span>Ahorro</span>
                <span>Gasto</span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">A la fecha</span>
              <SplitBar split={actualSplit} height="thin" />
              {actualSplit.mode === "ratio" && (
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span
                    className={cn(
                      "privacy-sensitive font-mono [font-variant-numeric:tabular-nums]",
                      actualSplit.savingsPercent < 0 ? "text-expense" : "text-income",
                    )}
                  >
                    {formatPercent(actualSplit.savingsPercent)}
                  </span>
                  <span className="privacy-sensitive font-mono text-expense [font-variant-numeric:tabular-nums]">
                    {formatPercent(actualSplit.expensePercent)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 pt-1">
              {chips.map((chip) => (
                <span
                  key={chip.key}
                  className="rounded border border-border px-1.5 py-0.5 text-[10px] tracking-wide text-muted-foreground"
                >
                  {chip.label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-expense/10 text-expense">
            <TrendingDown className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
```

**Two behaviors to preserve exactly as written:**

- **The two rows resolve independently.** `projectedIsDegenerate` and `actualIsDegenerate` are computed separately in `page.tsx`, so the card can legitimately show a split bar on top and currency amounts below. This is the common state early in a month: actuals are degenerate before payday income posts while the projection is already meaningful. Do not add a rule forcing both rows into the same mode — each row tells the truth about its own data.
- **`font-serif` vs `font-mono` is a semantic convention, not a visual one.** `--font-serif` and `--font-mono` both resolve to Space Mono (`app/globals.css:105-106`). The codebase uses `font-serif` for hero values and `font-mono` for secondary figures. The component above follows that. Do not "fix" the apparent inconsistency by collapsing them.

- [ ] **Step 2: Verify it typechecks and lints**

Run: `pnpm typecheck && pnpm lint`
Expected: no errors

Note: the component is not yet rendered anywhere, so there is nothing to see in the browser at this step. That is expected — Task 5 wires it in.

- [ ] **Step 3: Commit**

```bash
git add components/dashboard/projection-card.tsx
git commit -m "feat: add merged proyeccion de cierre card"
```

---

### Task 3: MetricStrip component

**Files:**
- Create: `components/dashboard/metric-strip.tsx`

**Interfaces:**
- Consumes: `Card`/`CardContent`, `Tooltip` primitives, `cn`.
- Produces: `MetricStrip` accepting `MetricStripProps` with two `MetricStripItem` halves. Task 5 renders it.

- [ ] **Step 1: Create the component**

Create `components/dashboard/metric-strip.tsx`:

```tsx
import type React from "react"
import { ArrowUpRight, ArrowDownRight, CircleHelp } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

export interface MetricStripItem {
  label: string
  help?: React.ReactNode
  value: string
  change: number | null
  changeLabel?: string
  // "income": subir es favorable. "expense": subir es desfavorable.
  variant: "income" | "expense"
}

interface MetricStripProps {
  left: MetricStripItem
  right: MetricStripItem
}

function StripHalf({ item, align }: { item: MetricStripItem; align: "start" | "end" }) {
  // Se copia a una const local para que TypeScript estreche el tipo: el
  // estrechamiento sobre item.change (acceso a propiedad) es mas fragil.
  const change = item.change
  const hasNumericChange = change !== null
  const isPositive = hasNumericChange && change > 0
  const isNegative = hasNumericChange && change < 0
  const isFavorable = item.variant === "expense" ? isNegative : isPositive

  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1",
        align === "end" && "sm:justify-end",
      )}
    >
      <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {item.label}
        {item.help && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-label="Info" className="inline-flex">
                <CircleHelp className="h-3 w-3 text-muted-foreground/80" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
              {item.help}
            </TooltipContent>
          </Tooltip>
        )}
      </span>
      <span
        className={cn(
          "privacy-sensitive whitespace-nowrap font-serif text-base font-bold tracking-tight [font-variant-numeric:tabular-nums]",
          item.variant === "income" ? "text-income" : "text-expense",
        )}
      >
        {item.value}
      </span>
      <span className="flex items-center gap-0.5 whitespace-nowrap text-[11px]">
        {isPositive && <ArrowUpRight className={cn("h-3 w-3", isFavorable ? "text-income" : "text-expense")} />}
        {isNegative && <ArrowDownRight className={cn("h-3 w-3", isFavorable ? "text-income" : "text-expense")} />}
        <span
          className={cn(
            "privacy-sensitive",
            !hasNumericChange && "text-muted-foreground",
            // Sin color cuando change es exactamente 0: ni favorable ni desfavorable.
            // isFavorable es false para ambos variants en ese caso, asi que sin
            // este guard el 0,00% se pintaria de rojo. Igual criterio que KPICard.
            (isPositive || isNegative) && (isFavorable ? "text-income" : "text-expense"),
          )}
        >
          {hasNumericChange ? `${isPositive ? "+" : ""}${change.toFixed(2)}%` : "N/A"}
        </span>
        {item.changeLabel && <span className="text-muted-foreground">{item.changeLabel}</span>}
      </span>
    </div>
  )
}

export function MetricStrip({ left, right }: MetricStripProps) {
  return (
    // py-0 es necesario: Card trae py-6 propio, que haria la franja ~48px mas alta.
    <Card className="border border-border py-0">
      <CardContent className="grid grid-cols-2 items-center gap-0 p-0">
        <div className="px-4 py-3">
          <StripHalf item={left} align="start" />
        </div>
        <div className="border-l border-border px-4 py-3">
          <StripHalf item={right} align="end" />
        </div>
      </CardContent>
    </Card>
  )
}
```

- [ ] **Step 2: Verify it typechecks and lints**

Run: `pnpm typecheck && pnpm lint`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add components/dashboard/metric-strip.tsx
git commit -m "feat: add ingresos/gastos metric strip"
```

---

### Task 4: SaldoActualCard typography

Small and self-contained: removes the one-off type scale that keeps the hero value from sharing a baseline with its neighbors. Compiles and is reviewable on its own.

**Files:**
- Modify: `components/dashboard/saldo-actual-card.tsx:56, 74-82`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing new. Props unchanged.

- [ ] **Step 1: Align the value to the shared scale**

In `components/dashboard/saldo-actual-card.tsx`, replace the value `<p>` className (currently `text-xl` with `break-words`):

```tsx
            <p
              className={cn(
                "privacy-sensitive whitespace-nowrap font-serif text-2xl font-bold leading-tight tracking-tight [font-variant-numeric:tabular-nums]",
                valueVariant === "income" && "text-income",
                valueVariant === "expense" && "text-expense",
              )}
            >
```

`break-words` is dropped because tier 1 gives this card ~490px at desktop — the value no longer needs to wrap, and wrapping is what broke its baseline against the other cards.

- [ ] **Step 2: Give it the same height contract as KPICard**

In `components/dashboard/saldo-actual-card.tsx:56`, add `h-full`:

```tsx
    <Card className="border border-border h-full flex flex-col">
```

- [ ] **Step 3: Verify typecheck and lint**

Run: `pnpm typecheck && pnpm lint`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add components/dashboard/saldo-actual-card.tsx
git commit -m "refactor: align saldo actual value to the shared KPI type scale"
```

---

### Task 5: Reduce KPICard and compose the two tiers

**This is one atomic change.** Reducing `KPICardProps` and deleting the call sites that use the removed props cannot be split — the tree does not compile between them. It is also the task that changes what the user actually sees.

**Files:**
- Modify: `components/dashboard/kpi-cards.tsx` (imports, `KPICardProps`, `KPICard`, and the whole `KPICards` body)

**Interfaces:**
- Consumes: `ProjectionCard` (Task 2), `MetricStrip` and `MetricStripItem` (Task 3).
- Produces: `KPICards` with an **unchanged** public prop signature — `app/(dashboard)/page.tsx` needs no edit. `KPICard` becomes internal-only with a reduced signature.

- [ ] **Step 1: Replace `KPICardProps` and `KPICard`**

In `components/dashboard/kpi-cards.tsx`, replace everything from `interface KPICardProps {` through the closing brace of `function KPICard` with:

```tsx
interface KPICardProps {
  // string, no ReactNode: los títulos son de una sola línea por contrato de diseño.
  title: string
  titleHelp?: React.ReactNode
  value: string
  subtitle?: React.ReactNode
  icon: React.ReactNode
  variant?: "default" | "income" | "expense"
  valueVariant?: "default" | "income" | "expense"
  subtitleVariant?: "default" | "income" | "expense"
}

function KPICard({
  title,
  titleHelp,
  value,
  subtitle,
  icon,
  variant = "default",
  valueVariant,
  subtitleVariant,
}: KPICardProps) {
  const resolvedValueVariant = valueVariant ?? variant
  const resolvedSubtitleVariant = subtitleVariant ?? "default"

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span className="leading-tight">{title}</span>
              {titleHelp && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" aria-label="Info" className="inline-flex">
                      <CircleHelp className="h-3 w-3 text-muted-foreground/80" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
                    {titleHelp}
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
            <p
              className={cn(
                "privacy-sensitive whitespace-nowrap font-serif text-2xl font-bold tracking-tight [font-variant-numeric:tabular-nums]",
                resolvedValueVariant === "income" && "text-income",
                resolvedValueVariant === "expense" && "text-expense",
              )}
            >
              {value}
            </p>
            {subtitle && (
              <div
                className={cn(
                  "text-xs",
                  resolvedSubtitleVariant === "default" && "text-muted-foreground",
                  resolvedSubtitleVariant === "income" && "text-income",
                  resolvedSubtitleVariant === "expense" && "text-expense",
                )}
              >
                {subtitle}
              </div>
            )}
          </div>
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-md",
              variant === "income" && "bg-income/10 text-income",
              variant === "expense" && "bg-expense/10 text-expense",
              variant === "default" && "bg-muted text-muted-foreground",
            )}
          >
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
```

What this deletes and why:
- **`change` / `changeLabel` props and the whole footer block** — no caller passes them after Task 5. The variation figures now live in `MetricStrip`, which carries its own arrow and favorability logic (Task 3).
- **`hasNumericChange`, `isPositive`, `isNegative`, `isExpense`, `isFavorableChange`, `isUnfavorableChange`** — all existed only to color that footer.
- **`mt-auto` on the footer** — this is what pinned the change row to the floor of a stretched card and produced the void.
- **`title: React.ReactNode` → `title: string`** — makes the one-line-title rule a compile error rather than a convention, so the `<br />` hack cannot come back.

Between this step and Step 3 the file does not compile — four call sites still pass the removed props. That is expected. Do not commit here; Steps 2 and 3 finish the change.

- [ ] **Step 2: Update the imports**

At the top of `components/dashboard/kpi-cards.tsx`, the import block becomes:

```tsx
import type React from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Wallet, CircleHelp } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ProjectionModel } from "@/lib/projections"
import { SaldoActualCard } from "@/components/dashboard/saldo-actual-card"
import { ProjectionCard } from "@/components/dashboard/projection-card"
import { MetricStrip } from "@/components/dashboard/metric-strip"
```

Everything dropped from the old import block, and why:

| Dropped | Reason |
|---|---|
| `Badge`, `getCategoryBadgeStyle`, `getMetricBadgeStyle` | the badge stacks are gone — `ProjectionCard` renders plain chips |
| `PiggyBank` | Ahorro estimado no longer exists as its own card |
| `TrendingUp`, `TrendingDown` | Ingresos/Gastos moved to `MetricStrip`, which imports its own arrows; `ProjectionCard` imports its own `TrendingDown` |
| `ArrowUpRight`, `ArrowDownRight` | used only by the variation footer that Step 1 deleted |

Also delete the now-unused local `ProjectionModel` type alias and the `projectionModelLabel` constant at lines 9-15. `ProjectionModel` now comes from `lib/projections.ts` (imported above), and the label map lives in `lib/kpi-projection-display.ts` from Task 1.

- [ ] **Step 3: Replace the JSX body of `KPICards`**

Replace everything from `return (` through the closing `)` of the `KPICards` function:

```tsx
  return (
    <div className="space-y-4">
      {/* Tier 1: nivel, resultado del mes, proyección */}
      <div className="grid gap-4 auto-rows-fr md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
        <SaldoActualCard
          cumulativeBalance={cumulativeBalance ?? null}
          prevMonthLabel={prevMonthLabel}
          currentMonthNetARS={currentMonthNetARS}
          prevMonthClosingARS={prevMonthClosingARS}
        />
        <KPICard
          title="Balance del mes"
          titleHelp="Resultado neto del mes a la fecha: ingresos menos egresos que impactan el balance (gastos + transferencias que impactan balance)."
          value={formatCurrency(data.balance)}
          subtitle={data.balance >= 0 ? "Superávit" : "Déficit"}
          icon={<Wallet className="h-5 w-5" />}
          variant="default"
          valueVariant={data.balance < 0 ? "expense" : "default"}
          subtitleVariant={data.balance >= 0 ? "income" : "expense"}
        />
        <ProjectionCard
          projectionModel={data.projectionModel}
          projectionIncludesTransfers={data.projectionIncludesTransfers}
          projectionIncludesScheduledExpenses={data.projectionIncludesScheduledExpenses}
          projectedIsDegenerate={data.projectedIsDegenerate}
          actualIsDegenerate={data.actualIsDegenerate}
          savingsRateProjected={data.savingsRateProjected}
          projectedExpenseRate={data.projectedExpenseRate}
          savingsRateActual={data.savingsRateActual}
          currentExpenseRate={data.currentExpenseRate}
          projectedSavingsAmount={data.projectedSavingsAmount}
          projectedExpenses={data.projectedExpenses}
          actualSavingsAmount={data.actualSavingsAmount}
          actualExpensesForProjection={data.actualExpensesForProjection}
        />
      </div>

      {/* Tier 2: los dos componentes que alimentan el balance del mes */}
      <MetricStrip
        left={{
          label: "Ingresos",
          help: "Total de ingresos registrados en el mes actual a la fecha. La variación compara este acumulado con el total del mes anterior.",
          value: formatCurrency(data.totalIncome),
          change: data.incomeChange,
          changeLabel: "variación",
          variant: "income",
        }}
        right={{
          label: "Gastos",
          help: "Total de gastos del mes actual a la fecha (sin incluir transferencias que impactan balance). La variación se calcula contra el total comparable del mes anterior.",
          value: formatCurrency(data.totalExpenses),
          change: data.expenseChange,
          changeLabel: "variación",
          variant: "expense",
        }}
      />
    </div>
  )
```

Note the titles: `Balance del mes` has no `<br />` and no `(a la fecha)` — that qualifier now lives only in the tooltip, so every tier-1 title is one line.

- [ ] **Step 4: Verify typecheck, lint and the full test suite**

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: all pass, and `tsc` is now clean again — the four call sites that broke it in Step 1 are gone. `pnpm lint` includes `lint:dates`, which matters because `SaldoActualCard` imports `formatDateOnlyCompactAR`; no date logic changed, so it must stay clean.

If `tsc` still reports an error on `KPICard`, a call site is passing a prop the reduced `KPICardProps` no longer accepts — delete the prop, do not re-add it to the interface.

- [ ] **Step 5: Verify in the browser**

Start the dev server via the preview tool (never `pnpm dev` in a shell) and load `/`. Confirm:
- Tier 1 shows three cards, tier 2 shows one divided strip.
- All three tier-1 values sit on the same baseline at the same size.
- No card has a large empty gap in its middle.
- The projection card shows two bars, the thin one labelled "A la fecha".

- [ ] **Step 6: Commit**

```bash
git add components/dashboard/kpi-cards.tsx
git commit -m "feat: restructure dashboard KPI row into two tiers"
```

This is the first commit where the dashboard visibly changes. Everything before it was additive or cosmetic.

---

### Task 6: Responsive and state verification

Pure verification. No code unless a defect is found.

**Files:**
- Modify (only if a defect is found): `components/dashboard/kpi-cards.tsx`, `components/dashboard/projection-card.tsx`, `components/dashboard/metric-strip.tsx`

- [ ] **Step 1: Check all four breakpoints**

With the dev server running, use `resize_window` and screenshot at each:

| Width | Expected |
|---|---|
| 1650 (desktop) | tier 1 at `1.5fr 1fr 1fr`, strip two-up |
| 1280 (laptop) | same as desktop — `lg` is the top breakpoint now |
| 768 (tablet) | tier 1 two columns with the third card wrapping, strip two-up |
| 375 (mobile) | tier 1 single column stacked, **strip still two-up** |

The body must never scroll horizontally at any width.

- [ ] **Step 2: Verify privacy mode**

Toggle privacy mode via the dashboard's privacy toggle. Every currency amount and every percentage in both tiers must blur. If any value stays sharp, it is missing the `privacy-sensitive` class.

- [ ] **Step 3: Verify light and dark themes**

Toggle the theme. Confirm the split bars are legible in both — the `bg-muted` track must be distinguishable from both `bg-income` and `bg-expense`.

- [ ] **Step 4: Verify the overspend render path**

The clamping logic is unit-tested in Task 1, but confirm it renders. In `components/dashboard/kpi-cards.tsx`, temporarily hardcode `savingsRateProjected={-12.4}` and `projectedExpenseRate={112.4}` on the `ProjectionCard`. Expected: the thick bar is fully expense-colored, and the label reads `-12.40%` in expense color. **Revert the hardcoded values before committing.**

- [ ] **Step 5: Verify the degenerate render path**

Same approach: temporarily set `projectedIsDegenerate={true}`. Expected: the thick bar is replaced by two currency amounts; the card keeps its structure and does not collapse. **Revert before committing.**

- [ ] **Step 6: Verify the actual_to_date chip omission**

Temporarily set `projectionModel="actual_to_date"`. Expected: two chips (`SIN PROYECCIÓN`, `+TRANSF`/`SIN TRANSF`) and no scheduled chip. **Revert before committing.**

- [ ] **Step 7: Verify a negative Saldo Actual**

`SaldoActualCard` switches to `text-expense` when `balance.ars < 0`, and Task 4 removed its `break-words` fallback. Temporarily pass a negative `cumulativeBalance.balance.ars` (e.g. `-4148873.49`) and confirm the value renders in expense color on one line without overflowing the hero card. **Revert before committing.**

- [ ] **Step 8: Confirm the working tree is clean of temporary edits**

Run: `git diff`
Expected: empty, or only genuine defect fixes. If a defect was fixed, commit it:

```bash
git add -A
git commit -m "fix: correct KPI row rendering at <breakpoint/state>"
```

---

### Task 7: Version bump and changelog

Required by CLAUDE.md before any PR. This is a `feat:` — minor bump.

**Files:**
- Modify: `lib/changelog.ts`
- Modify: `package.json`
- Modify: `CHANGELOG.md`

- [ ] **Step 1: Bump `APP_VERSION`**

In `lib/changelog.ts:15`:

```ts
export const APP_VERSION = "0.26.0";
```

- [ ] **Step 2: Add the in-app changelog entry**

Add to the **top** of the `CHANGELOG` array in `lib/changelog.ts` (the array is typed `ChangelogVersion[]`; `type` must be one of `"new" | "improved" | "fixed" | "removed"`):

```ts
  {
    version: "0.26.0",
    date: "2026-08-15",
    title: "Dos Niveles",
    changes: [
      {
        type: "improved",
        title: "El panel principal ordena sus métricas en dos niveles",
        description:
          "Las seis tarjetas del encabezado competían por el mismo ancho y quedaban con huecos vacíos al forzarlas a la misma altura. Ahora hay dos niveles: saldo actual, balance del mes y proyección de cierre arriba, y una franja compacta debajo con los ingresos y gastos del mes, que son justamente los que forman ese balance.",
      },
      {
        type: "improved",
        title: "Ahorro y gasto estimados se unificaron en una sola tarjeta",
        description:
          "Las dos tarjetas mostraban siempre el mismo reparto visto de dos maneras: sus porcentajes suman 100 por definición. Ahora hay una única tarjeta de proyección de cierre con una barra dividida entre ahorro y gasto, y una segunda barra más fina con el reparto real a la fecha para comparar de un vistazo cuánto se está desviando la proyección.",
      },
      {
        type: "improved",
        title: "La configuración de la proyección ocupa una sola línea",
        description:
          "El modelo, la inclusión de transferencias y la de gastos programados se mostraban como seis filas de etiquetas repetidas en las dos tarjetas. Ahora son una línea compacta de etiquetas, y la explicación completa de qué significa cada una está en el ícono de ayuda.",
      },
      {
        type: "fixed",
        title: "Las tarjetas del panel ya no quedan con huecos en el medio",
        description:
          "Al forzar la misma altura sobre tarjetas con muy distinta cantidad de contenido, las más cortas quedaban con un espacio vacío grande y el dato de variación pegado al piso. Además, todos los montos comparten ahora el mismo tamaño y la misma línea de base, con números de ancho fijo para que no bailen entre tarjetas.",
      },
    ],
  },
```

- [ ] **Step 3: Sync `package.json`**

Set `"version": "0.26.0"`.

- [ ] **Step 4: Add the CHANGELOG.md entry**

Add a new `## [0.26.0] - 2026-08-15` heading under `[Unreleased]`, Keep a Changelog format:

```markdown
### Changed
- Dashboard KPI row restructured into two tiers: Saldo Actual, Balance del mes and Proyección de cierre on top, with an Ingresos/Gastos strip below.
- Ahorro estimado and Gasto estimado merged into a single Proyección de cierre card with a split bar, removing the duplicated metadata stack.
- Projection config (model, transfers, scheduled expenses) collapsed from six badge rows to one chip line, with the full explanation moved into the tooltip.

### Fixed
- KPI cards no longer render a large empty gap caused by forcing equal height over unequal content.
- All KPI values now share one type scale and baseline, with tabular numerals.
```

- [ ] **Step 5: Verify the version is consistent**

Run: `grep -n '"version"' package.json && grep -n 'APP_VERSION' lib/changelog.ts`
Expected: both read `0.26.0`

- [ ] **Step 6: Final full verification**

Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
Expected: all pass.

`pnpm typecheck` leads because it is far faster than a full build — but `pnpm build` now also fails on type errors, so this is belt and braces.

- [ ] **Step 7: Commit**

```bash
git add lib/changelog.ts package.json CHANGELOG.md
git commit -m "chore: bump to 0.26.0 and update changelogs"
```

---

## Notes for the implementer

**Why there are no component tests.** `vitest.config.ts` sets `environment: "node"` and `include: ["lib/**/*.test.ts"]`. There is no React Testing Library, no jsdom. Adding that infrastructure is outside this spec's scope. That is why Task 1 extracts every branch worth testing — clamping, degenerate mode, chip omission — into pure functions in `lib/`, and why Task 6 verifies the rest in a real browser rather than pretending a test covers it.

**Why `pnpm typecheck` is a required gate.** `pnpm lint` is `eslint . && pnpm lint:dates` and does not type check. This plan changes typed prop interfaces across four components, so a mistyped prop name would pass lint and fail at runtime. `pnpm build` catches type errors too, but takes minutes rather than seconds. The baseline tree is clean, so there is no pre-existing noise to filter out.

**Accepted duplication: `formatCurrency`.** After this plan, `kpi-cards.tsx`, `saldo-actual-card.tsx` and `projection-card.tsx` each define their own identical `Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })` helper. This is deliberate. The codebase has 27 such inline formatters and no shared helper; extracting one for three files while leaving 24 untouched would make the inconsistency worse, not better. A repo-wide sweep is the right fix and is out of scope here.

**Why the ahorro/gasto merge is safe.** `calculateSavingsRate(I, E) = (I−E)/I` and `calculateExpenseRate(I, E) = E/I` are called with the same operands at `app/(dashboard)/page.tsx:490-493`, so they sum to exactly 100% for every input. This is an algebraic identity, not a data coincidence, and the shared config it depends on was established deliberately by the 2026-08-07 projection rework.

**Do not touch `lib/projections.ts` or the computation block in `page.tsx`.** If a task seems to require it, the plan is wrong — stop and flag it.

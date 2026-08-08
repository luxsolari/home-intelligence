# Projection KPIs Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the broken Ahorro Estimado / Gasto Estimado dashboard KPIs (nonsensical percentages, non-durable admin settings) and rework them into a single, admin-controlled, timezone-correct projection that optionally incorporates Bola de Cristal scheduled expenses.

**Architecture:** One unified projection config (model/sensitivity/transfers/scheduled-expenses) read from global admin-only settings, applied once each to income and expenses in `app/(dashboard)/page.tsx`, with a non-additive "known-future floor" for expenses only and an absolute-ARS display fallback for degenerate ratios.

**Tech Stack:** Next.js 16 App Router (Server Components + Server Actions), Supabase (Postgres + RLS), TypeScript strict, Vitest, Tailwind/shadcn.

**Spec:** `docs/superpowers/specs/2026-08-07-projection-kpis-rework-design.md` — read this first for the *why* behind every decision below; this plan only covers the *how*.

## Global Constraints

- TypeScript strict mode; no `any` types — use/extend the types already in this codebase, don't invent parallel ones.
- Comments in Spanish (matching existing code); user-facing copy in Spanish.
- Server Actions: verify auth via `supabase.auth.getUser()` and role via `getCurrentProfile()` before any privileged write; call `revalidatePath()` after mutations. `getGlobalSetting`/`upsertGlobalSetting` already do this — no new auth code needed in this plan.
- Path alias `@/*` maps to project root.
- Run `pnpm lint:dates` after touching any date-related code (Task 5 touches date math).
- Migration files use Supabase CLI timestamp naming `YYYYMMDDHHMMSS_description.sql`, placed in `supabase/migrations/`.
- No new npm dependencies are needed anywhere in this plan.
- Before the PR: bump `APP_VERSION` in `lib/changelog.ts` AND `version` in `package.json` (this PR is `feat:`-level → minor bump), add a `CHANGELOG.md` entry (Keep a Changelog format, Spanish, matching existing entries' voice), add a `lib/changelog.ts` entry (in-app changelog, Spanish). Task 7 does this.
- Remove any `[v0]` debug logs before considering a task done (none are introduced by this plan, but keep this in mind while editing).

---

### Task 1: Degenerate-threshold and expense-floor helpers in `lib/projections.ts`

**Files:**
- Modify: `lib/projections.ts`
- Test: `lib/projections.test.ts`

**Interfaces:**
- Consumes: nothing new (uses existing `ProjectionModel` type already in this file).
- Produces (used by Task 5):
  - `PROJECTION_DEGENERATE_RATE_THRESHOLD: number` (exported constant, value `300`)
  - `isProjectionDegenerate(income: number, rate: number): boolean`
  - `resolveExpenseProjectedValueWithFloor(model: ProjectionModel, statisticalExpenses: number, currentExpenses: number, scheduledExpensesRemaining: number, includeScheduledExpenses: boolean): number`

This is the only task with genuinely pure, DB-free logic, so it's the one place in this plan doing real TDD (write failing test → verify red → implement → verify green).

- [ ] **Step 1: Write the failing tests**

Add to the end of `lib/projections.test.ts` (inside the existing `describe("projections math", ...)` block, after the last `it(...)`, before the closing `})`), and add the two new names to the existing `import { ... } from "./projections"` block at the top of the file:

```ts
import { describe, expect, it } from "vitest"
import {
  calculateExpenseRate,
  calculateMonthOverMonthChange,
  calculateSavingsRate,
  getCurrentWeight,
  isProjectionDegenerate,
  resolveExpenseProjectedValue,
  resolveExpenseProjectedValueWithFloor,
  resolveIncomeProjectedValue,
  resolveProjectionModel,
  resolveProjectionSensitivity,
} from "./projections"
```

```ts
  it("flags degenerate rates: non-positive income or |rate| over the threshold", () => {
    expect(isProjectionDegenerate(0, 40)).toBe(true)
    expect(isProjectionDegenerate(-100, 40)).toBe(true)
    expect(isProjectionDegenerate(100, 301)).toBe(true)
    expect(isProjectionDegenerate(100, -301)).toBe(true)
  })

  it("does not flag a normal rate as degenerate", () => {
    expect(isProjectionDegenerate(100, 40)).toBe(false)
    expect(isProjectionDegenerate(100, -40)).toBe(false)
    expect(isProjectionDegenerate(100, 300)).toBe(false)
  })

  it("expense floor: returns the statistical value when scheduled expenses are excluded", () => {
    expect(resolveExpenseProjectedValueWithFloor("prorated_current", 600, 450, 200, false)).toBe(600)
  })

  it("expense floor: floors up to the known total when it exceeds the statistical estimate", () => {
    // known = actual 450 + scheduled 300 = 750, which is greater than the statistical 600
    expect(resolveExpenseProjectedValueWithFloor("prorated_current", 600, 450, 300, true)).toBe(750)
  })

  it("expense floor: keeps the statistical estimate when it already exceeds the known total", () => {
    // known = actual 450 + scheduled 50 = 500, which is less than the statistical 600
    expect(resolveExpenseProjectedValueWithFloor("prorated_current", 600, 450, 50, true)).toBe(600)
  })

  it("expense floor: is a no-op under actual_to_date regardless of the toggle", () => {
    expect(resolveExpenseProjectedValueWithFloor("actual_to_date", 450, 450, 300, true)).toBe(450)
  })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test -- projections.test.ts`
Expected: FAIL — `isProjectionDegenerate`/`resolveExpenseProjectedValueWithFloor` are not exported from `./projections`.

- [ ] **Step 3: Implement the two functions**

Append to the end of `lib/projections.ts` (after `resolveProjectionSensitivity`):

```ts
export const PROJECTION_DEGENERATE_RATE_THRESHOLD = 300

export function isProjectionDegenerate(income: number, rate: number): boolean {
  return income <= 0 || Math.abs(rate) > PROJECTION_DEGENERATE_RATE_THRESHOLD
}

export function resolveExpenseProjectedValueWithFloor(
  model: ProjectionModel,
  statisticalExpenses: number,
  currentExpenses: number,
  scheduledExpensesRemaining: number,
  includeScheduledExpenses: boolean,
): number {
  if (model === "actual_to_date" || !includeScheduledExpenses) return statisticalExpenses

  const knownExpenses = currentExpenses + scheduledExpensesRemaining
  return Math.max(statisticalExpenses, knownExpenses)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test -- projections.test.ts`
Expected: PASS, all tests in the file green.

- [ ] **Step 5: Commit**

```bash
git add lib/projections.ts lib/projections.test.ts
git commit -m "feat: add degenerate-rate guard and known-future expense floor to projections"
```

---

### Task 2: Add an `isProjected` option to `getMonthlyTotals`

**Files:**
- Modify: `lib/actions/transactions.ts:722` (the `getMonthlyTotals` function)

**Interfaces:**
- Consumes: nothing new.
- Produces (used by Task 5): `getMonthlyTotals(year: number, month: number, options?: { isProjected?: boolean }): Promise<GlobalTotals | null>` — same return type as today; `options.isProjected` defaults to `false` so both existing call sites (`app/(dashboard)/page.tsx:369-370`) keep working unmodified.

There are only two call sites of `getMonthlyTotals` in the whole repo, both in `app/(dashboard)/page.tsx` (lines 369-370), both touched by Task 5. This task has no meaningful pure-logic unit to TDD (it's a thin Supabase query wrapper) — verification is TypeScript compilation plus the manual dashboard check done in Task 5, where the new third argument is actually exercised.

- [ ] **Step 1: Change the function signature and the `is_projected` filter**

In `lib/actions/transactions.ts`, replace:

```ts
export async function getMonthlyTotals(year: number, month: number) {
  const supabase = await createClient()
  const scope = await getDataScope()

  let query = supabase
    .from("transactions")
    .select(`
      transaction_type,
      amount_ars,
      amount_usd_oficial,
      amount_usd_crypto,
      is_balance_deducting,
      transaction_date,
      account_id,
      destination_account_id,
      is_account_opening_balance,
      category:categories(is_savings_transfer)
    `)
    .eq("is_projected", false)
    .eq("year", year)
    .eq("month", month)
```

with:

```ts
export async function getMonthlyTotals(
  year: number,
  month: number,
  options: { isProjected?: boolean } = {},
) {
  const { isProjected = false } = options
  const supabase = await createClient()
  const scope = await getDataScope()

  let query = supabase
    .from("transactions")
    .select(`
      transaction_type,
      amount_ars,
      amount_usd_oficial,
      amount_usd_crypto,
      is_balance_deducting,
      transaction_date,
      account_id,
      destination_account_id,
      is_account_opening_balance,
      category:categories(is_savings_transfer)
    `)
    .eq("is_projected", isProjected)
    .eq("year", year)
    .eq("month", month)
```

Nothing else in the function body changes — the rest of `getMonthlyTotals` (scope filtering, `aggregateGlobalTotals` call) already works identically for either value of `is_projected`.

- [ ] **Step 2: Type-check**

Run: `pnpm exec tsc --noEmit`
Expected: no new errors. (The two existing call sites pass only 2 arguments, which is valid since `options` now defaults to `{}`.)

- [ ] **Step 3: Commit**

```bash
git add lib/actions/transactions.ts
git commit -m "feat: let getMonthlyTotals fetch scheduled (is_projected) totals"
```

---

### Task 3: Migrate projection settings from per-user to admin-global

**Files:**
- Create: `supabase/migrations/20260807000001_projection_settings_global.sql`

**Interfaces:**
- Consumes: nothing.
- Produces (used by Tasks 4 and 5): four rows in the global `settings` table — `projection_model` (`prorated_current`), `projection_sensitivity` (`normal`), `projection_include_transfers` (`true`), `projection_include_scheduled_expenses` (`true`) — readable via the existing `getGlobalSetting(key)` (`lib/actions/settings.ts:119`).

This follows the exact precedent of `supabase/migrations/20260629000007_large_amount_global_setting.sql`: delete stale per-user rows for the retired keys, then seed global defaults with `ON CONFLICT DO NOTHING` (so it's safe to re-run and never clobbers an admin's already-migrated values).

- [ ] **Step 1: Write the migration file**

Create `supabase/migrations/20260807000001_projection_settings_global.sql`:

```sql
-- Move projection settings from per-user to admin-global scope, and collapse the
-- previously independent per-card (savings/expense) keys into one unified config.
-- Clear any user overrides so the global settings table becomes the single source of truth.
DELETE FROM public.user_settings
WHERE key IN (
  'savings_projection_model',
  'savings_projection_income_model',
  'expense_projection_model',
  'expense_projection_include_transfers',
  'savings_projection_include_transfers',
  'projection_sensitivity'
);

-- Ensure sensible global defaults exist (INSERT only — don't overwrite if admin already set them).
INSERT INTO public.settings (key, value, updated_at)
VALUES
  ('projection_model',                      'prorated_current', now()),
  ('projection_sensitivity',                'normal',           now()),
  ('projection_include_transfers',          'true',             now()),
  ('projection_include_scheduled_expenses', 'true',             now())
ON CONFLICT (key) DO NOTHING;
```

- [ ] **Step 2: Apply the migration locally**

Run (macOS with Colima — adjust `<you>` to your username, or drop the `DOCKER_HOST` prefix entirely on Docker Desktop, per `CLAUDE.md`):

```bash
DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" supabase migration up
```

Expected: the migration applies with no errors, and existing local data is preserved (this only touches `settings`/`user_settings` rows).

- [ ] **Step 3: Verify the seeded rows**

Run:

```bash
DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" supabase db execute --sql "select key, value from public.settings where key like 'projection_%' order by key;"
```

Expected output: four rows —
```
projection_include_scheduled_expenses | true
projection_include_transfers          | true
projection_model                      | prorated_current
projection_sensitivity                | normal
```

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260807000001_projection_settings_global.sql
git commit -m "feat: move projection settings to global admin-only scope"
```

---

### Task 4: Rewrite `settings-projections.tsx` around the unified global settings

**Files:**
- Modify: `components/configuracion/settings-projections.tsx` (full rewrite of the file's logic; same component name/export/props so `components/admin/settings-sistema.tsx:114` needs no change)

**Interfaces:**
- Consumes: `upsertGlobalSetting(key: string, value: string): Promise<{ success: boolean; error?: string }>` (`lib/actions/settings.ts:126`, already exists, already admin-checked). Receives the same `settings: Record<string, string>` prop as before (still sourced from `getSettingsMap()` in `app/(dashboard)/admin/sistema/page.tsx` — no change needed there, since after Task 3's migration these four keys only ever live in the global `settings` table, which `getSettingsMap()` already reads).
- Produces: no new exports — `SettingsProjections` keeps the same name/props, just changes what it reads/writes internally.

- [ ] **Step 1: Replace the full file contents**

Replace the entire contents of `components/configuracion/settings-projections.tsx` with:

```tsx
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { upsertGlobalSetting } from "@/lib/actions/settings"
import { Loader2, RotateCcw, Save } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

interface SettingsProjectionsProps {
  settings: Record<string, string>
}

type ProjectionModel = "prorated_current" | "actual_to_date" | "last_month"
type ProjectionSensitivity = "conservative" | "normal" | "aggressive"

const DEFAULT_PROJECTION_MODEL: ProjectionModel = "prorated_current"
const DEFAULT_INCLUDE_TRANSFERS = true
const DEFAULT_INCLUDE_SCHEDULED_EXPENSES = true
const DEFAULT_PROJECTION_SENSITIVITY: ProjectionSensitivity = "normal"

function getProjectionHelp(model: ProjectionModel): string {
  if (model === "prorated_current") {
    return "Extrapolación mensual combina la referencia del mes anterior con el ritmo del mes en curso: al inicio pesa más el histórico y luego converge al comportamiento actual."
  }
  if (model === "actual_to_date") {
    return "Sin proyección: Ahorro estimado y Gasto estimado muestran el valor acumulado a la fecha, sin proyectar el resto del mes."
  }
  return "Toma los ingresos y gastos del mes anterior como estimación de cierre."
}

export function SettingsProjections({ settings }: SettingsProjectionsProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [projectionModel, setProjectionModel] = useState<ProjectionModel>(
    settings.projection_model === "actual_to_date" ||
      settings.projection_model === "last_month" ||
      settings.projection_model === "prorated_current"
      ? settings.projection_model
      : DEFAULT_PROJECTION_MODEL,
  )
  const [includeTransfers, setIncludeTransfers] = useState(settings.projection_include_transfers !== "false")
  const [includeScheduledExpenses, setIncludeScheduledExpenses] = useState(
    settings.projection_include_scheduled_expenses !== "false",
  )
  const [projectionSensitivity, setProjectionSensitivity] = useState<ProjectionSensitivity>(
    settings.projection_sensitivity === "conservative" ||
      settings.projection_sensitivity === "aggressive" ||
      settings.projection_sensitivity === "normal"
      ? settings.projection_sensitivity
      : DEFAULT_PROJECTION_SENSITIVITY,
  )

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    await Promise.all([
      upsertGlobalSetting("projection_model", projectionModel),
      upsertGlobalSetting("projection_include_transfers", includeTransfers ? "true" : "false"),
      upsertGlobalSetting("projection_include_scheduled_expenses", includeScheduledExpenses ? "true" : "false"),
      upsertGlobalSetting("projection_sensitivity", projectionSensitivity),
    ])
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setProjectionModel(DEFAULT_PROJECTION_MODEL)
    setIncludeTransfers(DEFAULT_INCLUDE_TRANSFERS)
    setIncludeScheduledExpenses(DEFAULT_INCLUDE_SCHEDULED_EXPENSES)
    setProjectionSensitivity(DEFAULT_PROJECTION_SENSITIVITY)
    await Promise.all([
      upsertGlobalSetting("projection_model", DEFAULT_PROJECTION_MODEL),
      upsertGlobalSetting("projection_include_transfers", DEFAULT_INCLUDE_TRANSFERS ? "true" : "false"),
      upsertGlobalSetting(
        "projection_include_scheduled_expenses",
        DEFAULT_INCLUDE_SCHEDULED_EXPENSES ? "true" : "false",
      ),
      upsertGlobalSetting("projection_sensitivity", DEFAULT_PROJECTION_SENSITIVITY),
    ])
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-serif text-lg font-semibold">Proyecciones</h3>
        <p className="text-sm text-muted-foreground">
          Configuración global del hogar para Ahorro estimado y Gasto estimado en el dashboard.
        </p>
      </div>

      <div className="rounded-md border border-border bg-muted/30 p-4">
        <p className="text-sm font-medium">Supuestos de cálculo</p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
          <li>Ahorro estimado y Gasto estimado usan el mismo modelo, sensibilidad y transferencias: son dos vistas (ahorro vs. gasto) de una única proyección, no configuraciones independientes.</li>
          <li>La sensibilidad solo afecta el modelo <strong>Extrapolación mensual</strong>.</li>
          <li>Las transferencias a reservas <strong>nunca</strong> se incluyen en las proyecciones, incluso cuando el toggle está activado (son dinero que se está guardando).</li>
          <li>Cuando "Incluir gastos programados" está activo, los movimientos programados (Bola de Cristal) del resto del mes actúan como piso del gasto proyectado — nunca se suman al valor estadístico, para no contar un mismo gasto dos veces.</li>
          <li>Esta configuración es global: aplica a todo el hogar, no a cada usuario por separado.</li>
        </ul>
      </div>

      <div className="space-y-4">
        <div className="space-y-2 rounded-md border border-border p-4">
          <Label htmlFor="projection-model">Modelo de proyección</Label>
          <Select value={projectionModel} onValueChange={(value) => setProjectionModel(value as ProjectionModel)}>
            <SelectTrigger id="projection-model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="prorated_current">Extrapolación mensual</SelectItem>
              <SelectItem value="actual_to_date">Sin proyección</SelectItem>
              <SelectItem value="last_month">Mes anterior</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{getProjectionHelp(projectionModel)}</p>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Extrapolación mensual</strong>.</p>
        </div>

        <div className="space-y-3 rounded-md border border-border p-4">
          <div className="flex items-center justify-between rounded-md border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir transferencias (excepto a reservas)</span>
            <Switch
              checked={includeTransfers}
              onCheckedChange={setIncludeTransfers}
              aria-label="Incluir transferencias en las proyecciones"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Predeterminado: <strong>Sí</strong>. Las transferencias a reservas se excluyen automáticamente.
          </p>

          <div className="flex items-center justify-between rounded-md border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir gastos programados (Bola de Cristal)</span>
            <Switch
              checked={includeScheduledExpenses}
              onCheckedChange={setIncludeScheduledExpenses}
              aria-label="Incluir gastos programados en Gasto estimado"
              disabled={projectionModel === "actual_to_date"}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Predeterminado: <strong>Sí</strong>. No aplica cuando el modelo es "Sin proyección".
          </p>
        </div>

        <div className="space-y-2 rounded-md border border-border p-4">
          <Label htmlFor="projection-sensitivity">Sensibilidad</Label>
          <Select
            value={projectionSensitivity}
            onValueChange={(value) => setProjectionSensitivity(value as ProjectionSensitivity)}
          >
            <SelectTrigger id="projection-sensitivity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="conservative">Conservador (más peso al mes anterior)</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="aggressive">Agresivo (más peso a la extrapolación mensual)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Ajusta cuánto influye el mes anterior cuando el modelo elegido es <strong>Extrapolación mensual</strong>.
          </p>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Normal</strong>.</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" onClick={handleResetDefaults} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button onClick={handleSave} disabled={saving || resetDone}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Type-check**

Run: `pnpm exec tsc --noEmit`
Expected: no errors. (`upsertMultipleSettings` is no longer imported by this file — confirm no unused-import lint warning either.)

- [ ] **Step 3: Manual verification**

Start the local stack and dev server (`supabase start` if not already running, then `pnpm dev`), sign in as an admin, go to `/admin/sistema` → **Proyecciones** tab. Change the model to "Sin proyección" and click "Guardar cambios". Then run:

```bash
DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" supabase db execute --sql "select key, value from public.settings where key = 'projection_model'; select key, value from public.user_settings where key = 'projection_model';"
```

Expected: the `settings` (global) row shows `actual_to_date`; the `user_settings` query returns **zero rows** — confirming the write landed globally, not per-user. Click "Restaurar predeterminados" afterward to leave the settings in the default state for Task 5's manual checks.

- [ ] **Step 4: Commit**

```bash
git add components/configuracion/settings-projections.tsx
git commit -m "feat: rewrite projection settings UI around unified global config"
```

---

### Task 5: Rewrite the projection calculation and date handling in `app/(dashboard)/page.tsx`

**Files:**
- Modify: `app/(dashboard)/page.tsx`

**Interfaces:**
- Consumes:
  - `getGlobalSetting(key: string): Promise<string | null>` (`lib/actions/settings.ts:119`)
  - `getMonthlyTotals(year, month, options?: { isProjected?: boolean })` (Task 2)
  - `isProjectionDegenerate(income, rate): boolean`, `resolveExpenseProjectedValueWithFloor(model, statisticalExpenses, currentExpenses, scheduledExpensesRemaining, includeScheduledExpenses): number` (Task 1)
  - `getDateOnlyInTZ(date: Date, ianaTimezone: string): string` (`lib/date-utils.ts:201`), `parseDateOnly(value: string): { year: number; month: number; day: number } | null` (`lib/date-utils.ts:29`)
- Produces (used by Task 6): the new `kpiData` shape —
  ```ts
  {
    totalIncome: number
    totalExpenses: number
    projectionBaseCurrentExpenses: number
    actualExpensesForProjection: number
    projectedExpenses: number
    projectedExpenseRate: number
    currentExpenseRate: number
    projectionModel: "prorated_current" | "actual_to_date" | "last_month"
    projectionIncludesTransfers: boolean
    projectionIncludesScheduledExpenses: boolean
    projectedIsDegenerate: boolean
    actualIsDegenerate: boolean
    projectedSavingsAmount: number
    actualSavingsAmount: number
    balance: number
    savingsRateActual: number
    savingsRateProjected: number
    incomeChange: number | null
    expenseChange: number | null
  }
  ```

This is the central task. It fixes both timezone bugs (day-counting AND wrong-month-queried) in one sequencing change, and replaces the two-independent-models computation with the single unified one.

- [ ] **Step 1: Update imports**

In `app/(dashboard)/page.tsx`, replace:

```ts
import { getSetting } from "@/lib/actions/settings"
```

with:

```ts
import { getGlobalSetting, getSetting } from "@/lib/actions/settings"
```

Replace:

```ts
import {
  calculateExpenseRate,
  calculateMonthOverMonthChange,
  calculateSavingsRate,
  resolveExpenseProjectedValue,
  resolveIncomeProjectedValue,
  resolveProjectionModel,
  resolveProjectionSensitivity,
} from "@/lib/projections"
```

with:

```ts
import {
  calculateExpenseRate,
  calculateMonthOverMonthChange,
  calculateSavingsRate,
  isProjectionDegenerate,
  resolveExpenseProjectedValue,
  resolveExpenseProjectedValueWithFloor,
  resolveIncomeProjectedValue,
  resolveProjectionModel,
  resolveProjectionSensitivity,
} from "@/lib/projections"
```

Replace:

```ts
import {
  DEFAULT_TIMEZONE,
  addDaysToDateOnly,
  addDaysToDateTime,
  daysUntilDateOnly,
  daysUntilDateTime,
  formatDateTimeInTZ,
  normalizeDateOnly,
  parseFlexibleDateTime,
} from "@/lib/date-utils"
```

with:

```ts
import {
  DEFAULT_TIMEZONE,
  addDaysToDateOnly,
  addDaysToDateTime,
  daysUntilDateOnly,
  daysUntilDateTime,
  formatDateTimeInTZ,
  getDateOnlyInTZ,
  normalizeDateOnly,
  parseDateOnly,
  parseFlexibleDateTime,
} from "@/lib/date-utils"
```

- [ ] **Step 2: Fix the timezone-sequencing bug — resolve `userTimezone` before deriving the current month**

Replace:

```ts
export default async function DashboardPage() {
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1
  const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1
  const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear
  const prevMonthLabel = `${MESES_ES[lastMonth - 1]} ${lastMonthYear}`
```

with:

```ts
export default async function DashboardPage() {
  const userTimezoneSetting = await getSetting("user_timezone")
  const userTimezone = userTimezoneSetting || DEFAULT_TIMEZONE
  const now = new Date()
  const todayParts = parseDateOnly(getDateOnlyInTZ(now, userTimezone))!
  const currentYear = todayParts.year
  const currentMonth = todayParts.month
  const elapsedDays = Math.max(todayParts.day, 1)
  const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1
  const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear
  const prevMonthLabel = `${MESES_ES[lastMonth - 1]} ${lastMonthYear}`
```

(The `!` is safe: `getDateOnlyInTZ` always returns a well-formed `YYYY-MM-DD` string built from `Intl.DateTimeFormat` parts, so `parseDateOnly` can't actually return `null` here.)

- [ ] **Step 3: Update the big `Promise.all` — remove the now-redundant timezone fetch, replace the 6 old per-card projection settings with 4 unified global ones, add the scheduled-totals query**

Replace the entire destructure-and-`Promise.all` block:

```ts
  const [
    recentTransactions,
    topTransactions,
    currentMonthTotals,
    lastMonthTotals,
    yearlyTotals,
    initialExchangeRatesResult,
    exchangeHistoryResult,
    cryptoHistoryResult,
    accountsResult,
    cumulativeResult,
    lastVerazCheck,
    verazIntervalSetting,
    savingsProjectionModelSetting,
    legacySavingsIncomeProjectionModelSetting,
    expenseKpiProjectionModelSetting,
    expenseProjectionIncludeTransfersSetting,
    savingsProjectionIncludeTransfersSetting,
    projectionSensitivitySetting,
    refreshIntervalSetting,
    trackedCryptosSetting,
    customCryptosSetting,
    userTimezoneSetting,
    investmentOverviewResult,
  ] = await Promise.all([
    getTransactions({ limit: 5 }),
    getTopTransactionsByAmount({
      limit: 5,
      month: currentMonth,
      year: currentYear,
    }),
    getMonthlyTotals(currentYear, currentMonth),
    getMonthlyTotals(lastMonthYear, lastMonth),
    getYearlyTotals(currentYear),
    getLatestExchangeRates(),
    getExchangeRateHistory(5000),
    getCryptoPriceHistory(5000),
    getAccountsWithBalances(),
    getCumulativeBalance(),
    getSetting("ultimo_veraz"),
    getSetting("veraz_interval_days"),
    getSetting("savings_projection_model"),
    getSetting("savings_projection_income_model"),
    getSetting("expense_projection_model"),
    getSetting("expense_projection_include_transfers"),
    getSetting("savings_projection_include_transfers"),
    getSetting("projection_sensitivity"),
    getSetting("rates_refresh_interval"),
    getSetting("tracked_cryptos"),
    getSetting("custom_cryptos"),
    getSetting("user_timezone"),
    getInvestmentOverview(),
  ])
```

with:

```ts
  const [
    recentTransactions,
    topTransactions,
    currentMonthTotals,
    lastMonthTotals,
    scheduledMonthTotals,
    yearlyTotals,
    initialExchangeRatesResult,
    exchangeHistoryResult,
    cryptoHistoryResult,
    accountsResult,
    cumulativeResult,
    lastVerazCheck,
    verazIntervalSetting,
    projectionModelSetting,
    projectionSensitivitySetting,
    projectionIncludeTransfersSetting,
    projectionIncludeScheduledExpensesSetting,
    refreshIntervalSetting,
    trackedCryptosSetting,
    customCryptosSetting,
    investmentOverviewResult,
  ] = await Promise.all([
    getTransactions({ limit: 5 }),
    getTopTransactionsByAmount({
      limit: 5,
      month: currentMonth,
      year: currentYear,
    }),
    getMonthlyTotals(currentYear, currentMonth),
    getMonthlyTotals(lastMonthYear, lastMonth),
    getMonthlyTotals(currentYear, currentMonth, { isProjected: true }),
    getYearlyTotals(currentYear),
    getLatestExchangeRates(),
    getExchangeRateHistory(5000),
    getCryptoPriceHistory(5000),
    getAccountsWithBalances(),
    getCumulativeBalance(),
    getSetting("ultimo_veraz"),
    getSetting("veraz_interval_days"),
    getGlobalSetting("projection_model"),
    getGlobalSetting("projection_sensitivity"),
    getGlobalSetting("projection_include_transfers"),
    getGlobalSetting("projection_include_scheduled_expenses"),
    getSetting("rates_refresh_interval"),
    getSetting("tracked_cryptos"),
    getSetting("custom_cryptos"),
    getInvestmentOverview(),
  ])
```

- [ ] **Step 4: Remove the now-duplicate `userTimezone` line**

A few lines below, replace:

```ts
  const verazInterval = verazIntervalSetting ? parseInt(verazIntervalSetting) : 90
  const refreshInterval = parseInt(refreshIntervalSetting || "5")
  const userTimezone = userTimezoneSetting || DEFAULT_TIMEZONE
  const trackedCoinIds = (trackedCryptosSetting || "")
```

with:

```ts
  const verazInterval = verazIntervalSetting ? parseInt(verazIntervalSetting) : 90
  const refreshInterval = parseInt(refreshIntervalSetting || "5")
  const trackedCoinIds = (trackedCryptosSetting || "")
```

(`userTimezone` is already defined in Step 2, before the `Promise.all`.)

- [ ] **Step 5: Replace the KPI computation block**

Replace the entire block from `// Calculate KPI data` through the end of the `kpiData` object literal:

```ts
  // Calculate KPI data
  const currentIncome = currentMonthTotals?.income.ars || 0
  const currentOperatingExpenses = currentMonthTotals?.expense.ars || 0
  const currentDeductingTransfers = currentMonthTotals?.transfer_deducting?.ars || 0
  const currentBalanceExpenses = currentOperatingExpenses + currentDeductingTransfers
  const balance = currentIncome - currentBalanceExpenses
  const lastIncome = lastMonthTotals?.income.ars || 0
  const lastOperatingExpenses = lastMonthTotals?.expense.ars || 0

  const elapsedDays = Math.max(now.getDate(), 1)
  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate()
  const savingsProjectionModel = resolveProjectionModel(
    savingsProjectionModelSetting || legacySavingsIncomeProjectionModelSetting,
    "prorated_current",
  )
  const expenseKpiProjectionModel = resolveProjectionModel(expenseKpiProjectionModelSetting, "actual_to_date")
  const expenseProjectionIncludesTransfers = expenseProjectionIncludeTransfersSetting === "true"
  const savingsProjectionIncludesTransfers = savingsProjectionIncludeTransfersSetting === "true"
  const projectionSensitivity = resolveProjectionSensitivity(projectionSensitivitySetting, "normal")

  // For projections: use non-savings transfers when transfer inclusion is enabled
  const currentNonSavingsDeductingTransfers = currentMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const lastNonSavingsDeductingTransfers = lastMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const currentBalanceExpensesNonSavings = currentOperatingExpenses + currentNonSavingsDeductingTransfers
  const lastBalanceExpensesNonSavings = lastOperatingExpenses + lastNonSavingsDeductingTransfers

  const currentExpensesForExpenseProjection = expenseProjectionIncludesTransfers
    ? currentBalanceExpensesNonSavings
    : currentOperatingExpenses
  const lastExpensesForExpenseProjection = expenseProjectionIncludesTransfers
    ? lastBalanceExpensesNonSavings
    : lastOperatingExpenses

  const currentExpensesForSavingsProjection = savingsProjectionIncludesTransfers
    ? currentBalanceExpensesNonSavings
    : currentOperatingExpenses
  const lastExpensesForSavingsProjection = savingsProjectionIncludesTransfers
    ? lastBalanceExpensesNonSavings
    : lastOperatingExpenses
  const projectedIncome = resolveIncomeProjectedValue(
    savingsProjectionModel,
    currentIncome,
    lastIncome,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpenses = resolveExpenseProjectedValue(
    expenseKpiProjectionModel,
    currentExpensesForExpenseProjection,
    lastExpensesForExpenseProjection,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpensesForSavings = resolveExpenseProjectedValue(
    savingsProjectionModel,
    currentExpensesForSavingsProjection,
    lastExpensesForSavingsProjection,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpenseRate = calculateExpenseRate(projectedIncome, projectedExpenses)
  const currentExpenseRate = calculateExpenseRate(currentIncome, currentExpensesForExpenseProjection)
  const savingsRateProjected = calculateSavingsRate(projectedIncome, projectedExpensesForSavings)
  const savingsRateActual = calculateSavingsRate(currentIncome, currentExpensesForSavingsProjection)
  const incomeChange = calculateMonthOverMonthChange(currentIncome, lastIncome)
  const expenseChange = calculateMonthOverMonthChange(currentOperatingExpenses, lastOperatingExpenses)

  const kpiData = {
    totalIncome: currentIncome,
    totalExpenses: currentOperatingExpenses,
    projectionBaseCurrentExpenses: currentOperatingExpenses,
    projectedExpenses,
    projectedExpenseRate,
    currentExpenseRate,
    expenseKpiProjectionModel,
    expenseProjectionIncludesTransfers,
    savingsProjectionModel,
    savingsProjectionIncludesTransfers,
    balance,
    savingsRateActual,
    savingsRateProjected,
    incomeChange,
    expenseChange,
  }
```

with:

```ts
  // Calculate KPI data
  const currentIncome = currentMonthTotals?.income.ars || 0
  const currentOperatingExpenses = currentMonthTotals?.expense.ars || 0
  const currentDeductingTransfers = currentMonthTotals?.transfer_deducting?.ars || 0
  const currentBalanceExpenses = currentOperatingExpenses + currentDeductingTransfers
  const balance = currentIncome - currentBalanceExpenses
  const lastIncome = lastMonthTotals?.income.ars || 0
  const lastOperatingExpenses = lastMonthTotals?.expense.ars || 0

  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate()
  const projectionModel = resolveProjectionModel(projectionModelSetting, "prorated_current")
  // !== "false" (not === "true") so a missing/null setting defaults to the documented "true" default.
  const projectionIncludesTransfers = projectionIncludeTransfersSetting !== "false"
  const projectionIncludesScheduledExpenses = projectionIncludeScheduledExpensesSetting !== "false"
  const projectionSensitivity = resolveProjectionSensitivity(projectionSensitivitySetting, "normal")

  // For projections: use non-savings transfers when transfer inclusion is enabled
  const currentNonSavingsDeductingTransfers = currentMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const lastNonSavingsDeductingTransfers = lastMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const currentBalanceExpensesNonSavings = currentOperatingExpenses + currentNonSavingsDeductingTransfers
  const lastBalanceExpensesNonSavings = lastOperatingExpenses + lastNonSavingsDeductingTransfers

  const currentExpensesForProjection = projectionIncludesTransfers
    ? currentBalanceExpensesNonSavings
    : currentOperatingExpenses
  const lastExpensesForProjection = projectionIncludesTransfers
    ? lastBalanceExpensesNonSavings
    : lastOperatingExpenses

  // Movimientos programados (Bola de Cristal) del mes en curso, mismo criterio de transferencias
  const scheduledOperatingExpenses = scheduledMonthTotals?.expense.ars || 0
  const scheduledNonSavingsDeductingTransfers = scheduledMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const scheduledBalanceExpensesNonSavings = scheduledOperatingExpenses + scheduledNonSavingsDeductingTransfers
  const scheduledExpensesRemaining = projectionIncludesTransfers
    ? scheduledBalanceExpensesNonSavings
    : scheduledOperatingExpenses

  const projectedIncome = resolveIncomeProjectedValue(
    projectionModel,
    currentIncome,
    lastIncome,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const statisticalExpenses = resolveExpenseProjectedValue(
    projectionModel,
    currentExpensesForProjection,
    lastExpensesForProjection,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpenses = resolveExpenseProjectedValueWithFloor(
    projectionModel,
    statisticalExpenses,
    currentExpensesForProjection,
    scheduledExpensesRemaining,
    projectionIncludesScheduledExpenses,
  )
  const projectedExpenseRate = calculateExpenseRate(projectedIncome, projectedExpenses)
  const currentExpenseRate = calculateExpenseRate(currentIncome, currentExpensesForProjection)
  const savingsRateProjected = calculateSavingsRate(projectedIncome, projectedExpenses)
  const savingsRateActual = calculateSavingsRate(currentIncome, currentExpensesForProjection)
  const incomeChange = calculateMonthOverMonthChange(currentIncome, lastIncome)
  const expenseChange = calculateMonthOverMonthChange(currentOperatingExpenses, lastOperatingExpenses)

  const projectedIsDegenerate = isProjectionDegenerate(projectedIncome, projectedExpenseRate)
  const actualIsDegenerate = isProjectionDegenerate(currentIncome, currentExpenseRate)
  const projectedSavingsAmount = projectedIncome - projectedExpenses
  const actualSavingsAmount = currentIncome - currentExpensesForProjection

  const kpiData = {
    totalIncome: currentIncome,
    totalExpenses: currentOperatingExpenses,
    projectionBaseCurrentExpenses: currentOperatingExpenses,
    actualExpensesForProjection: currentExpensesForProjection,
    projectedExpenses,
    projectedExpenseRate,
    currentExpenseRate,
    projectionModel,
    projectionIncludesTransfers,
    projectionIncludesScheduledExpenses,
    projectedIsDegenerate,
    actualIsDegenerate,
    projectedSavingsAmount,
    actualSavingsAmount,
    balance,
    savingsRateActual,
    savingsRateProjected,
    incomeChange,
    expenseChange,
  }
```

Note `projectedExpenses`/`projectedExpensesForSavings`/`currentExpensesForSavingsProjection`/`lastExpensesForSavingsProjection` are gone entirely — both cards now share the exact same `projectedExpenses` and `currentExpensesForProjection`, which is the core bug fix.

- [ ] **Step 6: Type-check**

Run: `pnpm exec tsc --noEmit`
Expected: no errors. If you see "X is declared but never used" for anything projection-related, you missed a rename — cross-check against Step 5's replacement block.

- [ ] **Step 7: Run the date-contract linter**

Run: `pnpm lint:dates`
Expected: PASS (no new violations — this task only ever calls `new Date()` on the server's own current-instant clock or on explicit `{year, month}` numbers for calendar arithmetic, never on a `transaction_date`/date-only string).

- [ ] **Step 8: Manual dashboard check**

With the local Supabase stack and `pnpm dev` running, load `/` (the dashboard) as a logged-in user. Confirm:
- The page renders with no server error.
- "Ahorro estimado" and "Gasto estimado" no longer show absurd values like the ones in the original bug report — with the default seed data, expect plausible percentages or (if income is genuinely near zero in your local seed data) the ARS-amount fallback from Task 6.
- Open the browser devtools Network tab or add a temporary `console.log(currentYear, currentMonth)` — confirm they match today's actual Buenos Aires calendar date, not a day off from a UTC boundary. Remove any temporary log before committing.

- [ ] **Step 9: Commit**

```bash
git add "app/(dashboard)/page.tsx"
git commit -m "fix: unify projection model and fix month/day timezone calculation"
```

---

### Task 6: Update `kpi-cards.tsx` for the unified data shape, degenerate fallback, and new badge

**Files:**
- Modify: `components/dashboard/kpi-cards.tsx`

**Interfaces:**
- Consumes: the `kpiData` shape produced by Task 5 (see that task's "Produces" block).
- Produces: no external consumers — `KPICards` is only rendered from `app/(dashboard)/page.tsx:705`, already updated in Task 5.

- [ ] **Step 1: Update the `KPICardsProps` type**

Replace:

```ts
interface KPICardsProps {
  data: {
    totalIncome: number
    totalExpenses: number
    projectionBaseCurrentExpenses: number
    projectedExpenses: number
    projectedExpenseRate: number
    currentExpenseRate: number
    expenseKpiProjectionModel: ProjectionModel
    expenseProjectionIncludesTransfers: boolean
    savingsProjectionModel: ProjectionModel
    savingsProjectionIncludesTransfers: boolean
    balance: number
    savingsRateActual: number
    savingsRateProjected: number
    incomeChange: number | null
    expenseChange: number | null
  }
  cumulativeBalance?: {
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    firstTransactionDate: string | null
  } | null
  prevMonthLabel?: string
  currentMonthNetARS?: number
  prevMonthClosingARS?: number
}
```

with:

```ts
interface KPICardsProps {
  data: {
    totalIncome: number
    totalExpenses: number
    projectionBaseCurrentExpenses: number
    actualExpensesForProjection: number
    projectedExpenses: number
    projectedExpenseRate: number
    currentExpenseRate: number
    projectionModel: ProjectionModel
    projectionIncludesTransfers: boolean
    projectionIncludesScheduledExpenses: boolean
    projectedIsDegenerate: boolean
    actualIsDegenerate: boolean
    projectedSavingsAmount: number
    actualSavingsAmount: number
    balance: number
    savingsRateActual: number
    savingsRateProjected: number
    incomeChange: number | null
    expenseChange: number | null
  }
  cumulativeBalance?: {
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    firstTransactionDate: string | null
  } | null
  prevMonthLabel?: string
  currentMonthNetARS?: number
  prevMonthClosingARS?: number
}
```

- [ ] **Step 2: Replace the Ahorro estimado card**

Replace:

```tsx
      <KPICard
        title="Ahorro estimado"
        titleHelp={`Porcentaje estimado de ahorro al cierre de mes: (ingresos proyectados - gastos proyectados) / ingresos proyectados. Para esta proyección, ${data.savingsProjectionIncludesTransfers ? "se incluyen todas las transferencias que impactan balance excepto a ahorros" : "no se incluyen transferencias"}.`}
        value={`${data.savingsRateProjected.toFixed(2)}%`}
        subtitle={
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Modelo</span>
              <Badge className={cn("text-[10px] font-normal max-w-[180px]", getCategoryBadgeStyle())}>
                {projectionModelLabel[data.savingsProjectionModel]}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye transferencias</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.savingsProjectionIncludesTransfers ? "Sí" : "No"}
              </Badge>
            </div>
            <div className={cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1", getMetricBadgeStyle())}>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground whitespace-nowrap">A la fecha</span>
              <span className="privacy-sensitive font-semibold text-foreground">{data.savingsRateActual.toFixed(2)}%</span>
            </div>
          </div>
        }
        icon={<PiggyBank className="h-5 w-5" />}
        variant={data.savingsRateProjected >= 20 ? "income" : "default"}
      />
```

with:

```tsx
      <KPICard
        title="Ahorro estimado"
        titleHelp={`Estimación de ahorro al cierre de mes: ingresos proyectados menos gastos proyectados. Para esta proyección, ${data.projectionIncludesTransfers ? "se incluyen todas las transferencias que impactan balance excepto a ahorros" : "no se incluyen transferencias"}. Cuando el ingreso proyectado es insuficiente para expresar un porcentaje con sentido, se muestra el monto en pesos en su lugar.`}
        value={
          data.projectedIsDegenerate
            ? formatCurrency(data.projectedSavingsAmount)
            : `${data.savingsRateProjected.toFixed(2)}%`
        }
        subtitle={
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Modelo</span>
              <Badge className={cn("text-[10px] font-normal max-w-[180px]", getCategoryBadgeStyle())}>
                {projectionModelLabel[data.projectionModel]}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye transferencias</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionIncludesTransfers ? "Sí" : "No"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye gastos programados</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionModel === "actual_to_date"
                  ? "No aplica"
                  : data.projectionIncludesScheduledExpenses
                    ? "Sí"
                    : "No"}
              </Badge>
            </div>
            <div className={cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1", getMetricBadgeStyle())}>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground whitespace-nowrap">A la fecha</span>
              <span className="privacy-sensitive font-semibold text-foreground">
                {data.actualIsDegenerate ? formatCurrency(data.actualSavingsAmount) : `${data.savingsRateActual.toFixed(2)}%`}
              </span>
            </div>
          </div>
        }
        icon={<PiggyBank className="h-5 w-5" />}
        variant={
          data.projectedIsDegenerate
            ? data.projectedSavingsAmount > 0
              ? "income"
              : "default"
            : data.savingsRateProjected >= 20
              ? "income"
              : "default"
        }
      />
```

- [ ] **Step 3: Replace the Gasto estimado card**

Replace:

```tsx
      <KPICard
        title="Gasto estimado"
        titleHelp={`Porcentaje de gasto estimado al cierre de mes respecto a los ingresos proyectados. Para esta proyección, ${data.expenseProjectionIncludesTransfers ? "se incluyen todas las transferencias que impactan balance excepto a ahorros" : "no se incluyen transferencias"}.`}
        value={`${data.projectedExpenseRate.toFixed(2)}%`}
        subtitle={
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Modelo</span>
              <Badge className={cn("text-[10px] font-normal max-w-[180px]", getCategoryBadgeStyle())}>
                {projectionModelLabel[data.expenseKpiProjectionModel]}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye transferencias</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.expenseProjectionIncludesTransfers ? "Sí" : "No"}
              </Badge>
            </div>
            <div className={cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1", getMetricBadgeStyle())}>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground whitespace-nowrap">A la fecha</span>
              <span className="privacy-sensitive font-semibold text-foreground">{data.currentExpenseRate.toFixed(2)}%</span>
            </div>
          </div>
        }
        icon={<TrendingDown className="h-5 w-5" />}
        variant="expense"
      />
```

with:

```tsx
      <KPICard
        title="Gasto estimado"
        titleHelp={`Estimación de gasto al cierre de mes respecto a los ingresos proyectados. Para esta proyección, ${data.projectionIncludesTransfers ? "se incluyen todas las transferencias que impactan balance excepto a ahorros" : "no se incluyen transferencias"}. Cuando el ingreso proyectado es insuficiente para expresar un porcentaje con sentido, se muestra el monto en pesos en su lugar.`}
        value={
          data.projectedIsDegenerate
            ? formatCurrency(data.projectedExpenses)
            : `${data.projectedExpenseRate.toFixed(2)}%`
        }
        subtitle={
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Modelo</span>
              <Badge className={cn("text-[10px] font-normal max-w-[180px]", getCategoryBadgeStyle())}>
                {projectionModelLabel[data.projectionModel]}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye transferencias</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionIncludesTransfers ? "Sí" : "No"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye gastos programados</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionModel === "actual_to_date"
                  ? "No aplica"
                  : data.projectionIncludesScheduledExpenses
                    ? "Sí"
                    : "No"}
              </Badge>
            </div>
            <div className={cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1", getMetricBadgeStyle())}>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground whitespace-nowrap">A la fecha</span>
              <span className="privacy-sensitive font-semibold text-foreground">
                {data.actualIsDegenerate
                  ? formatCurrency(data.actualExpensesForProjection)
                  : `${data.currentExpenseRate.toFixed(2)}%`}
              </span>
            </div>
          </div>
        }
        icon={<TrendingDown className="h-5 w-5" />}
        variant="expense"
      />
```

- [ ] **Step 4: Type-check**

Run: `pnpm exec tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Manual visual check**

With `pnpm dev` running, reload `/`. Confirm both cards render, the "Incluye gastos programados" badge appears with a Sí/No/No aplica value, and (from Task 5's manual check) neither card shows an absurd percentage. Then, in `/admin/sistema` → Proyecciones, switch the model to "Sin proyección", save, and reload the dashboard — confirm the "Incluye gastos programados" badge now reads "No aplica" on both cards. Switch back to "Extrapolación mensual" afterward.

- [ ] **Step 6: Commit**

```bash
git add components/dashboard/kpi-cards.tsx
git commit -m "feat: render unified projection config and ARS fallback on KPI cards"
```

---

### Task 7: Docs, changelog, and version bump

**Files:**
- Modify: `docs/04-development-guide.md`
- Modify: `lib/changelog.ts`
- Modify: `CHANGELOG.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: nothing (pure documentation/metadata).
- Produces: nothing consumed by other tasks — this is the final wrap-up task.

- [ ] **Step 1: Fix the stale "Claves de Proyecciones" doc section**

In `docs/04-development-guide.md`, replace:

```
### Claves de Proyecciones (actuales)

Defaults recomendados para instalación nueva o reset:

- `projection_model`: `prorated_current`
- `projection_sensitivity`: `normal`
- `expense_projection_include_transfers`: `false`
- `savings_projection_include_transfers`: `false`
```

with:

```
### Claves de Proyecciones (actuales)

Configuración global (tabla `settings`, admin-only vía `upsertGlobalSetting`/`getGlobalSetting`).
Un único modelo aplica a ingresos y gastos: Ahorro estimado y Gasto estimado son
dos vistas de la misma proyección, no configuraciones independientes. Ver
`docs/superpowers/specs/2026-08-07-projection-kpis-rework-design.md`.

- `projection_model`: `prorated_current` | `actual_to_date` | `last_month` (default `prorated_current`)
- `projection_sensitivity`: `conservative` | `normal` | `aggressive` (default `normal`)
- `projection_include_transfers`: `true` | `false` (default `true`)
- `projection_include_scheduled_expenses`: `true` | `false` (default `true`) — gasto proyectado usa como piso lo ya ocurrido más lo programado en Bola de Cristal, sin sumarlo al valor estadístico
```

- [ ] **Step 2: Bump the in-app changelog**

In `lib/changelog.ts`, change:

```ts
export const APP_VERSION = "0.23.1";
```

to:

```ts
export const APP_VERSION = "0.24.0";
```

Then add a new entry at the top of the `CHANGELOG` array (immediately after `export const CHANGELOG: ChangelogVersion[] = [`, before the existing `0.23.1` entry):

```ts
  {
    version: "0.24.0",
    date: "2026-08-07",
    title: "Proyecciones Bajo Control",
    changes: [
      {
        type: "fixed",
        title: "Porcentajes de Ahorro/Gasto estimado fuera de rango",
        description:
          "Gasto estimado reutilizaba por error el ingreso proyectado de Ahorro estimado como denominador propio, y ningún cálculo protegía contra un ingreso proyectado cercano a cero, lo que podía mostrar porcentajes de miles de por ciento. Ahora ambas tarjetas comparten un único cálculo y, si el ingreso proyectado es demasiado chico para que un porcentaje tenga sentido, se muestra el monto en pesos en su lugar.",
      },
      {
        type: "fixed",
        title: "Configuración de proyecciones no persistía a nivel hogar",
        description:
          "Los cambios en Proyecciones (Admin > Sistema) se guardaban como preferencia personal de quien los editaba en vez de aplicarse a todo el hogar. Ahora usan la configuración global del sistema, igual que Cotizaciones y Transacciones.",
      },
      {
        type: "improved",
        title: "Modelo de proyección unificado",
        description:
          "Ahorro estimado y Gasto estimado ahora comparten un único modelo, sensibilidad y toggle de transferencias en vez de configurarse por separado.",
      },
      {
        type: "new",
        title: "Gastos programados en la proyección",
        description:
          "Gasto estimado puede incorporar los movimientos programados de Bola de Cristal como piso del gasto proyectado del resto del mes, sin sumarlos por separado al cálculo estadístico.",
      },
      {
        type: "fixed",
        title: "Cálculo de mes y días transcurridos ignoraba la zona horaria",
        description:
          "El mes y los días transcurridos usados en las proyecciones se calculaban con el reloj del servidor en vez de la zona horaria configurada, lo que cerca de la medianoche podía consultar el mes incorrecto.",
      },
    ],
  },
```

- [ ] **Step 3: Update the developer-facing changelog**

In `CHANGELOG.md`, replace:

```
## [Unreleased]

## [0.23.1] "El Doble Filo (parche)" - 2026-08-01
```

with:

```
## [Unreleased]

## [0.24.0] "Proyecciones Bajo Control" - 2026-08-07

### Fixed
- **Porcentajes de Ahorro/Gasto estimado fuera de rango** — `projectedIncome` (`app/(dashboard)/page.tsx`) se calculaba una sola vez usando el modelo de la tarjeta de ahorro y se reutilizaba, sin querer, como denominador de la tarjeta de gasto también; además ningún cálculo protegía contra un ingreso proyectado positivo pero ínfimo, lo que permitía porcentajes de miles de por ciento. Ambas tarjetas ahora comparten un único `projectedIncome`/`projectedExpenses`, y cuando el ingreso es insuficiente para que un porcentaje tenga sentido (`|tasa| > 300%` o ingreso ≤ 0) se muestra el monto en pesos en su lugar.
- **Configuración de Proyecciones no aplicaba a todo el hogar** — `settings-projections.tsx` escribía en la tabla per-user `user_settings` (`upsertMultipleSettings`) pese a vivir detrás de la ruta admin-only `/admin/sistema`, así que los cambios de un administrador solo se aplicaban a su propia sesión. Ahora usa `upsertGlobalSetting`/`getGlobalSetting` sobre la tabla global `settings`, siguiendo el mismo patrón que `large_amount_multiplier`.
- **Mes y días transcurridos de la proyección ignoraban la zona horaria** — `currentYear`/`currentMonth`/`elapsedDays` se derivaban del reloj del servidor antes incluso de resolver `user_timezone`, pudiendo consultar el mes incorrecto cerca de la medianoche en Buenos Aires. Ahora se resuelve la zona horaria primero y se deriva la fecha con `getDateOnlyInTZ`.

### Improved
- **Modelo de proyección unificado** — Ahorro estimado y Gasto estimado dejan de tener modelo, sensibilidad y toggle de transferencias independientes por tarjeta; ahora comparten una única configuración (`projection_model`, `projection_sensitivity`, `projection_include_transfers`), eliminando la clase de bug de la primera corrección de raíz.

### New
- **Gastos programados en la proyección** — Nuevo ajuste global `projection_include_scheduled_expenses`: cuando está activo, los movimientos programados (Bola de Cristal) del resto del mes actúan como piso del gasto proyectado (`Math.max` contra la estimación estadística, nunca se suman) para no contar un mismo gasto dos veces.

## [0.23.1] "El Doble Filo (parche)" - 2026-08-01
```

- [ ] **Step 4: Sync the package version**

In `package.json`, change:

```json
"version": "0.23.1",
```

to:

```json
"version": "0.24.0",
```

- [ ] **Step 5: Full verification pass**

Run, in order:

```bash
pnpm lint
pnpm lint:dates
pnpm exec tsc --noEmit
pnpm test
pnpm build
```

Expected: all pass with no new errors or warnings.

- [ ] **Step 6: Commit**

```bash
git add docs/04-development-guide.md lib/changelog.ts CHANGELOG.md package.json
git commit -m "chore: bump to 0.24.0 and update changelogs for projection rework"
```

---

## Self-Review Notes

- **Spec coverage**: §1 (unified global settings) → Tasks 3, 4. §2 (projection formula, income-not-floored, actual_to_date exemption, deletion of `*ForSavings` variables) → Tasks 1, 5. §3 (degenerate ARS fallback) → Tasks 1, 5, 6. §4 (timezone fix, both the day-counting and the wrong-month bug) → Task 5. §5 (KPI card UI, new badge) → Task 6. Testing section → Tasks 1 (unit), 5/6 (manual). File-by-file impact list → covered 1:1 by Tasks 1–7 (the spec's `lib/actions/transactions.ts` item is Task 2; `docs/04-development-guide.md` is Task 7).
- **Type consistency checked**: `kpiData`'s field names (Task 5 "Produces") match `KPICardsProps.data` (Task 6 Step 1) field-for-field. `resolveExpenseProjectedValueWithFloor`'s parameter order in Task 1's implementation matches every call site in Task 5 Step 5. `getMonthlyTotals`'s new third parameter shape (Task 2) matches its only new call site (Task 5 Step 3).
- **No placeholders**: every step above contains complete, copy-pasteable code or an exact shell command with its expected output — nothing deferred to "later" or "similar to above."

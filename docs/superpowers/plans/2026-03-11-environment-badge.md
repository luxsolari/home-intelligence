# Environment Badge Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a small environment badge ("Dev" / "Preview" / "Live") in the sidebar logo row so users always know which deployment they're on.

**Architecture:** `lib/env.ts` exports a pure `getAppEnvironment()` function that reads `process.env.VERCEL_ENV`. The dashboard layout (Server Component) calls it and passes the result as a new `env` prop to `<Sidebar>`. The sidebar renders an inline badge in the logo row.

> **Note — intentional deviation from spec:** The design spec proposed a separate `components/layout/environment-badge.tsx` Server Component. However, `sidebar.tsx` is a `"use client"` component — you cannot import a Server Component into a Client Component in Next.js App Router. Passing `env: AppEnvironment` as a plain data prop from the Server Component layout is the correct pattern here. The badge is 3 lines of JSX; a separate file would be over-engineering.

**Tech Stack:** Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui `Badge`

---

## File Map

| File | Change |
|------|--------|
| `lib/env.ts` | Create — `getAppEnvironment()` utility |
| `lib/env.test.ts` | Create — unit tests |
| `app/(dashboard)/layout.tsx` | Modify — call `getAppEnvironment()`, pass `env` to `<Sidebar>` |
| `components/layout/sidebar.tsx` | Modify — accept `env` prop, render badge in logo row |
| `lib/changelog.ts` + `package.json` | Bump to v0.5.4 |

---

## Chunk 1: Utility + Tests

### Task 1: Create `lib/env.ts` with tests

**Files:**
- Create: `lib/env.ts`
- Create: `lib/env.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `lib/env.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest"
import { getAppEnvironment } from "./env"

describe("getAppEnvironment", () => {
  const original = process.env.VERCEL_ENV

  afterEach(() => {
    process.env.VERCEL_ENV = original
  })

  it('returns "production" when VERCEL_ENV is "production"', () => {
    process.env.VERCEL_ENV = "production"
    expect(getAppEnvironment()).toBe("production")
  })

  it('returns "preview" when VERCEL_ENV is "preview"', () => {
    process.env.VERCEL_ENV = "preview"
    expect(getAppEnvironment()).toBe("preview")
  })

  it('returns "development" when VERCEL_ENV is undefined', () => {
    delete process.env.VERCEL_ENV
    expect(getAppEnvironment()).toBe("development")
  })

  it('returns "development" for any unrecognised value', () => {
    process.env.VERCEL_ENV = "something-else"
    expect(getAppEnvironment()).toBe("development")
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test --run lib/env.test.ts
```

Expected: FAIL — `getAppEnvironment` not found.

- [ ] **Step 3: Create `lib/env.ts`**

```ts
export type AppEnvironment = "production" | "preview" | "development"

export function getAppEnvironment(): AppEnvironment {
  const env = process.env.VERCEL_ENV
  if (env === "production") return "production"
  if (env === "preview") return "preview"
  return "development"
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test --run lib/env.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 5: Run lint**

```bash
pnpm lint
```

Expected: clean.

- [ ] **Step 6: Run full test suite**

```bash
pnpm test --run
```

Expected: all tests pass (no regressions).

- [ ] **Step 7: Commit**

```bash
git add lib/env.ts lib/env.test.ts
git commit -m "feat: add getAppEnvironment utility"
```

---

## Chunk 2: UI Integration

### Task 2: Wire env into Sidebar and render badge

**Files:**
- Modify: `app/(dashboard)/layout.tsx`
- Modify: `components/layout/sidebar.tsx`

#### Part A — Layout

- [ ] **Step 1: Update `app/(dashboard)/layout.tsx`**

Add import for `getAppEnvironment` and pass `env` to `<Sidebar>`. The full updated file:

```tsx
import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { AutoRefresh } from "@/components/layout/auto-refresh"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getSetting } from "@/lib/actions/settings"
import { getDataScope } from "@/lib/actions/data-scope"
import { TimezoneProvider, DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { redirect } from "next/navigation"
import { getAppEnvironment } from "@/lib/env"

const DEFAULT_REFRESH_INTERVAL = 30_000

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [profile, userTimezone, scope, refreshIntervalRaw] = await Promise.all([
    getCurrentProfile(),
    getSetting("user_timezone"),
    getDataScope(),
    getSetting("auto_refresh_interval"),
  ])

  if (!profile) {
    redirect("/auth/login")
  }

  const refreshInterval = refreshIntervalRaw !== null
    ? Number.parseInt(refreshIntervalRaw, 10)
    : DEFAULT_REFRESH_INTERVAL

  const env = getAppEnvironment()

  return (
    <TimezoneProvider timezone={userTimezone || DEFAULT_TIMEZONE}>
      <div className="flex h-screen overflow-hidden">
        <Sidebar profile={profile} scope={scope} env={env} />
        <main className="app-privacy-scope flex-1 overflow-y-auto bg-background">
          {children}
        </main>
        <AutoRefresh interval={Number.isFinite(refreshInterval) ? refreshInterval : DEFAULT_REFRESH_INTERVAL} />
      </div>
    </TimezoneProvider>
  )
}
```

#### Part B — Sidebar

- [ ] **Step 2: Update `components/layout/sidebar.tsx`**

Four changes:

**1. Add `AppEnvironment` import** (after existing imports):
```ts
import type { AppEnvironment } from "@/lib/env"
```

**2. Add `Badge` import**:
```ts
import { Badge } from "@/components/ui/badge"
```

**3. Add `env` to `SidebarProps`**:
```ts
interface SidebarProps {
  profile: Profile
  scope: DataScope
  env: AppEnvironment
}
```

**4. Update `Sidebar` function signature and logo row**:

Change `export function Sidebar({ profile, scope }: SidebarProps)` to include `env`:
```ts
export function Sidebar({ profile, scope, env }: SidebarProps) {
```

Replace the logo `<div>` (currently lines 51–58):
```tsx
      {/* Logo */}
      <div className="flex h-16 items-center justify-between border-b border-border px-6">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-primary">
            <span className="font-serif text-sm font-bold text-primary-foreground">H</span>
          </div>
          <span className="font-serif text-lg font-bold tracking-tight">Home Intelligence</span>
        </Link>
        <Badge
          variant="outline"
          className={
            env === "production"
              ? "border-green-500/40 bg-green-500/10 px-1.5 py-0 text-[10px] font-medium text-green-600 dark:text-green-400"
              : env === "preview"
                ? "border-amber-500/40 bg-amber-500/10 px-1.5 py-0 text-[10px] font-medium text-amber-600 dark:text-amber-400"
                : "border-blue-500/40 bg-blue-500/10 px-1.5 py-0 text-[10px] font-medium text-blue-600 dark:text-blue-400"
          }
        >
          {env === "production" ? "Live" : env === "preview" ? "Preview" : "Dev"}
        </Badge>
      </div>
```

- [ ] **Step 3: Run lint**

```bash
pnpm lint
```

Expected: clean.

- [ ] **Step 4: Run full test suite**

```bash
pnpm test --run
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/layout.tsx components/layout/sidebar.tsx
git commit -m "feat: add environment badge to sidebar"
```

---

## Chunk 3: Release

### Task 3: Version bump and PR

**Files:**
- Modify: `lib/changelog.ts`
- Modify: `package.json`

- [ ] **Step 1: Bump version to 0.5.4 in `lib/changelog.ts`**

Change `APP_VERSION` to `"0.5.4"` and add at the **top** of `CHANGELOG`:

```ts
  {
    version: "0.5.4",
    date: "2026-03-11",
    title: "Indicador de Entorno",
    description:
      "La barra lateral ahora muestra en qué entorno se está ejecutando la aplicación.",
    changes: [
      {
        type: "new",
        title: "Badge de entorno en el sidebar",
        description:
          "Un pequeño indicador en el área del logo muestra si estás en desarrollo local (Dev), una preview de Vercel (Preview) o producción (Live). Útil para administradores y desarrolladores que acceden a múltiples entornos.",
      },
    ],
  },
```

- [ ] **Step 2: Bump `package.json`**

Change `"version"` to `"0.5.4"`.

- [ ] **Step 3: Commit**

```bash
git add lib/changelog.ts package.json
git commit -m "chore: bump version to 0.5.4 (Indicador de Entorno)"
```

- [ ] **Step 4: Push and open PR**

```bash
git push
gh pr create \
  --title "feat: environment badge in sidebar (v0.5.4)" \
  --body "$(cat <<'EOF'
## Summary

- Small environment badge in the sidebar logo row: **Dev** (local), **Preview** (Vercel preview), **Live** (production)
- Detection via \`VERCEL_ENV\` env var (auto-injected by Vercel, no config needed)
- Color-coded: blue=Dev, amber=Preview, green=Live

## Test plan

- [ ] Local dev: badge shows **Dev** (blue)
- [ ] Vercel preview URL: badge shows **Preview** (amber)
- [ ] Production URL: badge shows **Live** (green)
- [ ] Unit tests: \`pnpm test --run lib/env.test.ts\` — 4 tests pass

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

# Environment Badge — Design Spec

**Date:** 2026-03-11
**Status:** Approved

---

## Problem

There is no visual indicator of which environment the app is running in. Developers, admins, and stakeholders accessing preview or production deployments have no at-a-glance confirmation of where they are.

---

## Goal

Display a small, persistent environment badge in the sidebar logo area so that users always know whether they are on a local, preview, or live deployment.

---

## Detection

Uses Vercel's auto-injected `VERCEL_ENV` environment variable (server-side only, never exposed to the client bundle):

| `VERCEL_ENV` value | Badge label | Color  |
|--------------------|-------------|--------|
| `"production"`     | Live        | Green  |
| `"preview"`        | Preview     | Amber  |
| `undefined` (local)| Dev         | Blue   |

---

## Architecture

### `lib/env.ts` (new)

Pure synchronous utility — no imports, easily testable:

```ts
export type AppEnvironment = "production" | "preview" | "development"

export function getAppEnvironment(): AppEnvironment {
  const env = process.env.VERCEL_ENV
  if (env === "production") return "production"
  if (env === "preview") return "preview"
  return "development"
}
```

### `components/layout/environment-badge.tsx` (new)

Server Component. Calls `getAppEnvironment()` and renders a styled `<Badge>`:

```tsx
import { getAppEnvironment } from "@/lib/env"
import { Badge } from "@/components/ui/badge"

const CONFIG = {
  production:  { label: "Live",    className: "border-green-500/40 bg-green-500/10 text-green-600 dark:text-green-400" },
  preview:     { label: "Preview", className: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  development: { label: "Dev",     className: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400" },
}

export function EnvironmentBadge() {
  const env = getAppEnvironment()
  const { label, className } = CONFIG[env]
  return (
    <Badge variant="outline" className={`text-[10px] font-medium px-1.5 py-0 ${className}`}>
      {label}
    </Badge>
  )
}
```

### `components/layout/sidebar.tsx` (modified)

Add `<EnvironmentBadge />` to the logo row, right-aligned:

```tsx
// Logo area (h-16 flex row):
<div className="flex h-16 items-center justify-between px-4 border-b">
  <div className="flex items-center gap-2">
    {/* existing logo icon + "Home Intelligence" text */}
  </div>
  <EnvironmentBadge />
</div>
```

---

## Files Changed

| File | Change |
|------|--------|
| `lib/env.ts` | New — `getAppEnvironment()` utility |
| `components/layout/environment-badge.tsx` | New — Server Component badge |
| `components/layout/sidebar.tsx` | Add `<EnvironmentBadge />` to logo row |

---

## Non-goals

- No runtime environment switching
- No admin-only visibility gating (badge is useful for all roles)
- No custom env var required — relies solely on `VERCEL_ENV`

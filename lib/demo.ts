/**
 * Demo mode.
 *
 * The public demo deployment is the same application pointed at a different
 * Supabase project, with `NEXT_PUBLIC_DEMO_MODE=true`. Every household instance
 * leaves the flag unset, so nothing here changes behaviour anywhere else.
 *
 * What the flag turns off is narrow and deliberate:
 *
 * - **Avatar upload.** The published account is a `viewer`, and `can_write()` is
 *   false for that role, so all three avatar storage policies already deny it.
 *   Hiding the control is purely so a visitor does not press a button that can
 *   only fail; the database is the boundary, as it should be.
 * - **Auto-sync on load.** Every dashboard mount POSTs to `/api/sync/all-prices`,
 *   which calls external price APIs. On a page strangers load, that is someone
 *   else's rate limit being spent, from a public site, for prices nobody reads.
 *
 * Everything else stays on. The demo is worth little if it is a different
 * application from the one being demonstrated.
 */

/** The single published account: a read-only `viewer`. Authoring nothing and
 *  writing nothing is what lets the demo deployment run with no service-role
 *  key — see supabase/demo/README.md. */
export const DEMO_ACCOUNT_EMAIL = "demo@ejemplo.com"

export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === "true"
}

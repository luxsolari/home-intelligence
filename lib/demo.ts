/**
 * Demo mode.
 *
 * The public demo deployment is the same application pointed at a different
 * Supabase project, with `NEXT_PUBLIC_DEMO_MODE=true`. Every household instance
 * leaves the flag unset, so nothing here changes behaviour anywhere else.
 *
 * What the flag turns off is narrow and deliberate:
 *
 * - **Avatar upload.** `can_write()` is true for members, so without this a
 *   public account could put arbitrary images into the demo project's storage.
 *   The UI hiding it is convenience, not a boundary — the storage policy in
 *   `supabase/demo/01-restrict-demo-account.sql` is what actually enforces it,
 *   because a determined visitor can call the storage API directly.
 * - **Auto-sync on load.** Every dashboard mount POSTs to `/api/sync/all-prices`,
 *   which calls external price APIs. On a page strangers load, that is someone
 *   else's rate limit being spent, from a public site, for prices nobody reads.
 *
 * Everything else stays on. The demo is worth little if it is a different
 * application from the one being demonstrated.
 */

/** The single published account. It authors none of the seeded data, so the
 *  periodic reset is "delete what this user created" rather than a restore. */
export const DEMO_ACCOUNT_EMAIL = "demo@ejemplo.com"

export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === "true"
}

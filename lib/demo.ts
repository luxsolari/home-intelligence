/**
 * Demo mode.
 *
 * The public demo deployment is the same application pointed at a different
 * Supabase project, with `NEXT_PUBLIC_DEMO_MODE=true`. Every household instance
 * leaves the flag unset, so nothing here changes behaviour anywhere else.
 *
 * What the flag turns off is narrow and deliberate:
 *
 * - **Avatar upload.** Storage writes are the one thing a visitor could leave
 *   behind that the hourly reset cannot undo: Supabase's
 *   `storage.protect_delete()` forbids deleting `storage.objects` from SQL, and
 *   `pg_cron` cannot call the Storage API. So the control is prevention, and
 *   `supabase/demo/01-restrict-demo-account.sql` is what enforces it in the
 *   database. Hiding the control is only so a visitor does not press a button
 *   that can fail.
 * - **Password change.** The demo prints its own credentials on the login page,
 *   so "knows the current password" authorizes nothing: any visitor could set a
 *   new one and lock out every visitor after them, permanently, because the
 *   hourly reset covers `public` tables and `profiles` and not `auth.users`.
 *   Enforcement is a `BEFORE UPDATE` trigger on `auth.users`, in the same
 *   `01-restrict-demo-account.sql`, because a session holder can reach GoTrue's
 *   `PUT /auth/v1/user` directly and no server action sees that call. The flag
 *   only replaces the form with a line explaining why.
 * - **Auto-sync on load.** Every dashboard mount POSTs to `/api/sync/all-prices`,
 *   which calls external price APIs. On a page strangers load, that is someone
 *   else's rate limit being spent, from a public site, for prices nobody reads.
 *
 * Everything else stays on. The demo is worth little if it is a different
 * application from the one being demonstrated.
 *
 * Everything the flag turns on is a label. A visitor arriving at the demo has no
 * way to know it is one, and no way to guess what to type, so demo mode says
 * both — on the auth pages and in the sidebar.
 */

export interface DemoAccount {
  email: string
  password: string
  /** Shown as the account's name, so a visitor can tell the two apart. */
  name: string
  /** One line on what this account can do. Rendered on the login page. */
  blurb: string
}

/**
 * The published accounts: a `member` and a `viewer`, both seeded personas with
 * history of their own.
 *
 * **Why two, and why these two.** A single read-only account made the demo
 * something to look at rather than try. Bruno is a `member`, so a visitor can
 * add, edit and delete their own records and see the approval flow for anything
 * belonging to someone else. Clara is a `viewer`, so the read-only experience is
 * still reachable without pretending it is the only one.
 *
 * Neither can change its own password or address: see the credential trigger in
 * `supabase/demo/01-restrict-demo-account.sql`.
 *
 * **Why not the admin.** `ana@ejemplo.com` stays unpublished with an unguessable
 * password. An admin could change household `settings`, which the hourly reset
 * does not cover, and could mint an invite — and a code redeemed inside the hour
 * creates an `auth.users` row the reset reports rather than removes. See
 * `supabase/demo/README.md`.
 *
 * **Why publishing these is safe.** Three things have to hold together, and all
 * three are in the database rather than here:
 *
 * 1. `supabase/demo/04-baseline-reset.sql` restores the whole household to a
 *    captured baseline every hour, so additions, edits and deletions are all
 *    undone. That is what makes it safe to publish an account that *owns* seeded
 *    data — Bruno authors a large share of it.
 * 2. `member_permissions` on the demo grants `own = 'allow'` and leaves anything
 *    belonging to someone else at `request`, so a visitor cannot touch Ana's
 *    records directly. Categories are blocked outright: they are admin-managed
 *    taxonomy and wrecking them would spoil the demo for the rest of the hour.
 * 3. A member's own-record writes pass RLS directly (migration
 *    `20260922000002`), so the demo deployment needs **no service-role key**.
 *    That is the property to protect: a key in a public deployment bypasses RLS
 *    on every table in the project, including the unrelated application this one
 *    is co-located with.
 *
 * The passwords are deliberately in the client bundle — they are printed on the
 * login page so a visitor can get in. `scripts/seed-demo.mjs` is plain `.mjs` and
 * cannot import this module, so the pair is repeated there.
 */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    email: "bruno@ejemplo.com",
    password: "demo-1234",
    name: "Bruno Ferrari",
    blurb: "Miembro: puede crear, editar y borrar sus propios registros.",
  },
  {
    email: "clara@ejemplo.com",
    password: "demo-1234",
    name: "Clara Medina",
    blurb: "Espectadora: sólo lectura, no puede modificar nada.",
  },
]

export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === "true"
}

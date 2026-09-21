/**
 * Says plainly that the household on screen is invented, so nobody mistakes it
 * for someone's real finances.
 *
 * It does not promise that anything gets wiped: the published account is a
 * `viewer`, and RLS refuses it every insert and update, so there is nothing a
 * visitor could add for a reset to take away. (The hourly job in
 * supabase/demo/02-reset-job.sql still runs — a viewer can edit its own display
 * name and preferences — but that is housekeeping, not something to warn about.)
 *
 * The colour is deliberate rather than a semantic token: this has to read as a
 * band across the top of someone else's data, in either theme, and white on
 * this red clears WCAG AA at this size.
 */
export function DemoBanner() {
  return (
    <div className="border-b-2 border-[#5c0202] bg-[#8a0303] px-4 py-3 text-center shadow-sm">
      <p className="font-mono text-xs font-bold tracking-[0.1em] text-white uppercase sm:text-sm">
        Modo demo — datos ficticios · cuenta de sólo lectura
      </p>
    </div>
  )
}

/**
 * Identifies this household as fabricated. The published member may edit it;
 * the hourly baseline reset restores those changes.
 */
export function DemoBanner() {
  return (
    <div className="border-b-2 border-[#5c0202] bg-[#8a0303] px-4 py-3 text-center shadow-sm">
      <p className="font-mono text-xs font-bold tracking-[0.1em] text-white uppercase sm:text-sm">
        Modo demo — datos ficticios
      </p>
    </div>
  )
}

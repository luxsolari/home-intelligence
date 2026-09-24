import { Loader2 } from "lucide-react"

/** Visual-only spinner with an accessible pending label. */
export function PendingIndicator({ label = "Procesando…" }: { label?: string }) {
  return (
    <span className="absolute inset-0 flex items-center justify-center" role="status">
      <Loader2 className="size-4 animate-spin [animation-duration:650ms]" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

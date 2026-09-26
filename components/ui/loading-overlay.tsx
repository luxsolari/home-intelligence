import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

interface LoadingOverlayProps {
  active: boolean
  /** Short label shown next to the spinner. Defaults to "Guardando…" */
  label?: string
  className?: string
}

/**
 * Full-viewport loading overlay. Renders a fixed, full-screen frosted-glass
 * backdrop with a centred floating pill containing a spinner and label.
 *
 * Usage: simply render `<LoadingOverlay active={isLoading} />` anywhere in
 * your component tree — no `relative` wrapper required.
 */
export function LoadingOverlay({ active, label = "Guardando…", className }: LoadingOverlayProps) {
  if (!active) return null
  return (
    <div
      className={cn(
        "fixed inset-0 z-[9999] flex items-center justify-center",
        "bg-background/50 backdrop-blur-sm",
        className,
      )}
    >
      <div className="flex items-center gap-3 border border-border bg-background/90 px-5 py-3.5">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">{label}</span>
      </div>
    </div>
  )
}

/** Visual-only spinner with an accessible pending label. */
export function PendingIndicator({ label = "Procesando…" }: { label?: string }) {
  return (
    <span className="absolute inset-0 flex items-center justify-center" role="status">
      <Loader2 className="size-4 animate-spin [animation-duration:650ms]" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

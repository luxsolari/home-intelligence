import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

interface LoadingOverlayProps {
  active: boolean
  className?: string
}

/**
 * Covers its nearest `relative`-positioned ancestor with a frosted-glass
 * overlay and a centred spinner while `active` is true.
 *
 * Usage: wrap your form/card in `<div className="relative">` and render
 * `<LoadingOverlay active={isLoading} />` as its first child.
 */
export function LoadingOverlay({ active, className }: LoadingOverlayProps) {
  if (!active) return null
  return (
    <div
      className={cn(
        "absolute inset-0 z-50 flex items-center justify-center rounded-[inherit]",
        "bg-background/60 backdrop-blur-[2px]",
        className,
      )}
    >
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  )
}

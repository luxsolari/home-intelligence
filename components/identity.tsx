import type { CSSProperties } from "react"
import { Badge } from "@/components/ui/display"
import { cn, getUserBadgeStyle } from "@/lib/utils"

interface HomeIntelligenceMarkProps {
  className?: string
}

export function HomeIntelligenceMark({ className }: HomeIntelligenceMarkProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 96"
      className={cn("text-foreground", className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="1" y="1" width="94" height="94" className="stroke-current" strokeWidth="2" />
      <path d="M8 48H88M48 8V88" className="stroke-muted-foreground/35" strokeWidth="1" />
      <path d="M22 20V76M22 48H50M50 20V76" className="stroke-current" strokeWidth="6" />
      <path d="M66 20H82M74 20V76M66 76H82" className="stroke-primary" strokeWidth="6" />
      <rect x="82" y="8" width="6" height="6" className="fill-primary" />
    </svg>
  )
}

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

interface OwnerBadgeProps {
  creator?: { full_name: string; avatar_color: string | null } | null
  className?: string
}

/** Badge de propietario, mismo estilo que el resto de la app. */
export function OwnerBadge({ creator, className }: OwnerBadgeProps) {
  if (!creator) return null
  return (
    <Badge
      variant="outline"
      className={cn(
        "privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]",
        className,
      )}
      style={getUserBadgeStyle(creator.avatar_color ?? undefined) as CSSProperties}
    >
      {creator.full_name}
    </Badge>
  )
}

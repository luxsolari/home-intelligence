import type { CSSProperties } from "react"
import { Badge } from "@/components/ui/badge"
import { cn, getUserBadgeStyle } from "@/lib/utils"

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

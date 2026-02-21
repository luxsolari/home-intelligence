import { UserAvatarBadge } from "./user-avatar-badge"
import { cn } from "@/lib/utils"

interface CreatorBadgeProps {
  name: string
  color?: string
  showName?: boolean
  size?: "sm" | "md"
  className?: string
}

export function CreatorBadge({ name, color, showName = true, size = "sm", className }: CreatorBadgeProps) {
  return (
    <div className={cn("inline-flex items-center gap-1.5", className)} title={`Creado por ${name}`}>
      <UserAvatarBadge name={name} color={color} size={size} />
      {showName && <span className="text-xs text-muted-foreground">{name}</span>}
    </div>
  )
}

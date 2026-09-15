import { cn } from "@/lib/utils"
import { Shield, User, Eye } from "lucide-react"
import type { UserRole } from "@/lib/types"

interface RoleBadgeProps {
  role: UserRole
  size?: "sm" | "md"
  showIcon?: boolean
  className?: string
}

const ROLE_CONFIG: Record<UserRole, { label: string; colorClass: string; icon: React.ElementType }> = {
  admin: {
    label: "Administrador",
    colorClass: "bg-expense/20 text-expense border-expense/40 dark:bg-expense/25 dark:border-expense/45",
    icon: Shield,
  },
  member: {
    label: "Miembro",
    colorClass: "bg-income/20 text-income border-income/40 dark:bg-income/25 dark:border-income/45",
    icon: User,
  },
  viewer: {
    label: "Espectador",
    colorClass: "bg-muted text-muted-foreground border-border",
    icon: Eye,
  },
}

export function RoleBadge({ role, size = "sm", showIcon = false, className }: RoleBadgeProps) {
  const config = ROLE_CONFIG[role] ?? ROLE_CONFIG.viewer
  const Icon = config.icon

  const sizeClasses = {
    sm: "px-1.5 py-0.5 text-[10px]",
    md: "px-2 py-1 text-xs",
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border font-medium",
        config.colorClass,
        sizeClasses[size],
        className,
      )}
    >
      {showIcon && <Icon className="h-3 w-3" />}
      {config.label}
    </span>
  )
}

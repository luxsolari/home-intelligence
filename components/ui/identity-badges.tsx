import Image from "next/image"
import { Shield, User, Eye } from "lucide-react"
import type { UserRole } from "@/lib/types"
import { cn } from "@/lib/utils"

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
        "inline-flex items-center gap-1 border font-medium",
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

interface UserAvatarBadgeProps {
  name: string
  color?: string
  avatarUrl?: string | null
  size?: "sm" | "md" | "lg"
  className?: string
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

function hashStringToColor(str: string): string {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  const colors = [
    "#ef4444", // red
    "#f97316", // orange
    "#f59e0b", // amber
    "#84cc16", // lime
    "#10b981", // emerald
    "#14b8a6", // teal
    "#06b6d4", // cyan
    "#3b82f6", // blue
    "#6366f1", // indigo
    "#8b5cf6", // violet
    "#a855f7", // purple
    "#ec4899", // pink
  ]
  return colors[Math.abs(hash) % colors.length]
}

export function UserAvatarBadge({ name, color, avatarUrl, size = "md", className }: UserAvatarBadgeProps) {
  const initials = getInitials(name)
  const bgColor = color || hashStringToColor(name)

  const sizeClasses = {
    sm: "h-6 w-6 text-[10px]",
    md: "h-8 w-8 text-xs",
    lg: "h-10 w-10 text-sm",
  }

  if (avatarUrl) {
    return (
      <div
        className={cn("relative overflow-hidden rounded-full", sizeClasses[size], className)}
        title={name}
      >
        <Image src={avatarUrl} alt={name} fill className="object-cover" sizes="40px" />
      </div>
    )
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full font-medium text-white",
        sizeClasses[size],
        className,
      )}
      style={{ backgroundColor: bgColor }}
      title={name}
    >
      {initials}
    </div>
  )
}

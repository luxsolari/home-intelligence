import Image from "next/image"
import { cn } from "@/lib/utils"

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

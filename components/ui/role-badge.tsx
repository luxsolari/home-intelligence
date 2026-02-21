import { cn } from "@/lib/utils"
import { Shield, User } from "lucide-react"

interface RoleBadgeProps {
  role: "admin" | "member"
  size?: "sm" | "md"
  showIcon?: boolean
  className?: string
}

export function RoleBadge({ role, size = "sm", showIcon = false, className }: RoleBadgeProps) {
  const isAdmin = role === "admin"

  const sizeClasses = {
    sm: "px-1.5 py-0.5 text-[10px]",
    md: "px-2 py-1 text-xs",
  }

  const iconSize = size === "sm" ? 10 : 12

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded font-medium",
        isAdmin
          ? "bg-expense/10 text-expense dark:bg-expense/20"
          : "bg-income/10 text-income dark:bg-income/20",
        sizeClasses[size],
        className,
      )}
    >
      {showIcon && (isAdmin ? <Shield className="h-3 w-3" /> : <User className="h-3 w-3" />)}
      {isAdmin ? "Admin" : "Miembro"}
    </span>
  )
}

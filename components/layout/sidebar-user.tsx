"use client"

import { useState } from "react"
import { UserAvatarBadge } from "@/components/ui/user-avatar-badge"
import { RoleBadge } from "@/components/ui/role-badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LogOut, UserCircle, MoreVertical } from "lucide-react"
import { signOut } from "@/lib/actions/profiles"
import Link from "next/link"

import type { UserRole } from "@/lib/types"

interface SidebarUserProps {
  name: string
  role: UserRole
  avatarColor: string
  avatarUrl?: string | null
}

export function SidebarUser({ name, role, avatarColor, avatarUrl }: SidebarUserProps) {
  const [signingOut, setSigningOut] = useState(false)
  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await signOut()
      window.location.href = "/auth/login"
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="border-t border-border px-3 py-4">
      <div className="flex items-center gap-3 border-l-2 border-primary bg-muted/50 px-3 py-2">
        <UserAvatarBadge name={name} color={avatarColor} avatarUrl={avatarUrl} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <RoleBadge role={role} size="sm" />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Abrir menú de usuario">
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href="/perfil" className="flex items-center gap-2">
                <UserCircle className="h-4 w-4" />
                Mi perfil
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={(event) => event.preventDefault()} onClick={handleSignOut} disabled={signingOut} aria-busy={signingOut} className="text-expense">
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}

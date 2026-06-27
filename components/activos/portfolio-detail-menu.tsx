"use client"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MoreVertical, Trash2 } from "lucide-react"

interface PortfolioDetailMenuProps {
  onRebalanceClick: () => void
  onCloseClick: () => void
  onDeleteClick: () => void
}

export function PortfolioDetailMenu({ onRebalanceClick, onCloseClick, onDeleteClick }: PortfolioDetailMenuProps) {
  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onRebalanceClick}>
            Rebalancear
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onCloseClick}>
            Cerrar Cartera
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button
        variant="ghost"
        size="sm"
        onClick={onDeleteClick}
        className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
        title="Eliminar cartera"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  )
}

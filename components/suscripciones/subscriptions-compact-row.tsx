"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { TableCell, TableRow } from "@/components/ui/table"
import { cn, getSubscriptionStatusStyle, getUserBadgeStyle } from "@/lib/utils"
import type { CSSProperties } from "react"
import { daysUntilDateOnly, daysUntilDateTime, formatDateOnlyCompactAR, normalizeDateOnly } from "@/lib/date-utils"
import { toMonthlyCost } from "@/lib/subscription-utils"
import { PERIOD_LABELS, STATUS_LABELS } from "./subscription-form"
import { SubscriptionForm } from "./subscription-form"
import type { Subscription, SubscriptionCategory } from "@/lib/types"
import { MoreHorizontal, Edit, Trash2, ToggleLeft } from "lucide-react"
import { useState } from "react"

interface SubscriptionsCompactRowProps {
  subscription: Subscription
  categories: SubscriptionCategory[]
  isAdmin: boolean
  deletingId: string | null
  onDelete: (id: string) => void
  onToggleActive: (id: string, isActive: boolean) => void
  onOpenDetail: (s: Subscription) => void
}

export function SubscriptionsCompactRow({
  subscription: s,
  categories,
  isAdmin,
  deletingId,
  onDelete,
  onToggleActive,
  onOpenDetail,
}: SubscriptionsCompactRowProps) {
  const renewalValue = s.renewal_at || s.renewal_date
  const days = renewalValue
    ? renewalValue.includes("T")
      ? daysUntilDateTime(renewalValue)
      : daysUntilDateOnly(normalizeDateOnly(renewalValue))
    : null
  const isRenewalSoon = days !== null && days <= 7

  const monthlyCostUsd = s.cost_usd > 0 ? toMonthlyCost(s.cost_usd, s.period) : null
  const monthlyCostArs = s.cost_ars > 0 ? toMonthlyCost(s.cost_ars, s.period) : null
  const showMonthly = s.period !== "monthly" && s.period !== "free"

  const isInactive = s.status === "inactivo"
  const [deleteOpen, setDeleteOpen] = useState(false)

  return (
    <>
      {/* Confirm delete dialog — rendered outside DropdownMenu to avoid Radix nesting issue */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar suscripción?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente la suscripción a{" "}
              <strong>{s.service_name}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => onDelete(s.id)}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Desktop row */}
      <TableRow
        className={cn(
          "cursor-pointer hover:bg-muted/50",
          isInactive && "opacity-60",
        )}
        onClick={() => onOpenDetail(s)}
      >
        {/* Status badge */}
        <TableCell className="w-[110px]">
          <Badge className={cn("text-[10px]", getSubscriptionStatusStyle(s.status))}>
            {STATUS_LABELS[s.status] ?? s.status}
          </Badge>
        </TableCell>

        {/* Name + category + badges */}
        <TableCell>
          <div className="min-w-0">
            <span className="privacy-sensitive block truncate font-medium leading-snug">{s.service_name}</span>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {s.category && (
                <Badge variant="outline" className="text-[10px] px-1 py-0">
                  {s.category}
                </Badge>
              )}
              {s.is_shared && (
                <Badge variant="outline" className="text-[10px] px-1 py-0 border-violet-400 bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300">
                  Compartida
                </Badge>
              )}
              {s.creator && (
                <Badge
                  variant="outline"
                  className="privacy-sensitive h-4 text-[10px] px-1 py-0 font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                  style={getUserBadgeStyle(s.creator.avatar_color) as CSSProperties}
                >
                  {s.creator.full_name}
                </Badge>
              )}
            </div>
          </div>
        </TableCell>

        {/* Period */}
        <TableCell className="hidden sm:table-cell">
          <span className="text-sm">{PERIOD_LABELS[s.period] ?? s.period}</span>
        </TableCell>

        {/* Cost */}
        <TableCell className="hidden md:table-cell">
          <div className="font-mono text-sm privacy-sensitive">
            {s.cost_usd > 0 && <div>${s.cost_usd.toFixed(2)} USD</div>}
            {s.cost_ars > 0 && <div>${s.cost_ars.toFixed(2)} ARS</div>}
            {s.cost_usd === 0 && s.cost_ars === 0 && <span className="text-muted-foreground">—</span>}
          </div>
        </TableCell>

        {/* Monthly equiv */}
        <TableCell className="hidden lg:table-cell">
          {showMonthly && (
            <div className="text-xs text-muted-foreground font-mono privacy-sensitive">
              {monthlyCostUsd !== null && monthlyCostUsd > 0 && (
                <div>~${monthlyCostUsd.toFixed(2)}/mo USD</div>
              )}
              {monthlyCostArs !== null && monthlyCostArs > 0 && (
                <div>~${monthlyCostArs.toFixed(2)}/mo ARS</div>
              )}
            </div>
          )}
        </TableCell>

        {/* Renewal date */}
        <TableCell className="hidden sm:table-cell">
          {renewalValue ? (
            <span className={cn("text-sm", isRenewalSoon && "font-medium text-amber-600")}>
              {formatDateOnlyCompactAR(normalizeDateOnly(renewalValue))}
              {days !== null && (
                <span className="ml-1 text-xs text-muted-foreground">({days}d)</span>
              )}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </TableCell>

        {/* Actions */}
        <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <SubscriptionForm
                subscription={s}
                categories={categories}
                isAdmin={isAdmin}
                trigger={
                  <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                    <Edit className="mr-2 h-4 w-4" />
                    Editar
                  </DropdownMenuItem>
                }
              />
              <DropdownMenuItem onClick={() => onToggleActive(s.id, s.is_active)}>
                <ToggleLeft className="mr-2 h-4 w-4" />
                {s.is_active ? "Desactivar" : "Activar"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                disabled={deletingId === s.id}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Eliminar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
    </>
  )
}

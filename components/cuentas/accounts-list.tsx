"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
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
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { AccountForm, ACCOUNT_TYPE_LABELS } from "./account-form"
import { AccountDetailsModal } from "./account-details-modal"
import { deleteAccount } from "@/lib/actions/accounts"
import { cn, getAccountTypeBadgeStyle } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { logClientError } from "@/lib/server-error-utils"
import type { Account } from "@/lib/types"

const ACCOUNT_TYPE_ORDER: Account["type"][] = [
  "cash",
  "bank",
  "digital_wallet",
  "credit_card",
  "investment",
  "legacy",
]

const ACCOUNT_TYPE_SECTION_LABELS: Record<string, string> = {
  cash:           "Efectivo",
  bank:           "Cuentas Bancarias",
  digital_wallet: "Billeteras Digitales",
  credit_card:    "Tarjetas de Crédito",
  investment:     "Cuentas de Inversión",
  legacy:         "Cuentas de Legado",
}

interface AccountsListProps {
  accounts: Account[]
  isAdmin: boolean
  isViewer?: boolean
  balances?: Record<string, number>
  assetTotals?: Record<string, { ars: number; usd: number }>
}

interface AccountCardProps {
  account: Account
  isAdmin: boolean
  isViewer: boolean
  balance?: number
  assetTotal?: { ars: number; usd: number }
  onDetails: (account: Account) => void
}

function AccountCard({ account, isAdmin, isViewer, balance, assetTotal, onDetails }: AccountCardProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const isCreditCard = account.type === "credit_card"
  const isInvestment = account.type === "investment"
  const isLegacy = account.type === "legacy"

  const hasARS = isInvestment && (assetTotal?.ars ?? 0) > 0
  const hasUSD = isInvestment && (assetTotal?.usd ?? 0) > 0
  const hasNoAssets = isInvestment && !hasARS && !hasUSD

  async function handleDelete() {
    setIsDeleting(true)
    try {
      const result = await deleteAccount(account.id)
      if (result.success) {
        toast({
          title: result.pending ? "Solicitud enviada" : "Cuenta eliminada",
          description: result.pending
            ? "Se envió una solicitud de eliminación al administrador"
            : "La cuenta se eliminó correctamente",
        })
        router.refresh()
      } else {
        toast({ title: "Error", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deleting account:", error)
      toast({ title: "Error", description: "Ocurrió un error inesperado", variant: "destructive" })
    } finally {
      setIsDeleting(false)
      setDeleteDialogOpen(false)
    }
  }

  return (
    <>
      <Card
        className="cursor-pointer p-4 transition-colors hover:bg-muted/40"
        onClick={() => onDetails(account)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-white text-xs font-bold"
              style={{ backgroundColor: account.color }}
            >
              {account.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="privacy-sensitive truncate font-medium text-sm">{account.name}</p>
              <Badge className={cn("mt-1 text-[10px]", getAccountTypeBadgeStyle(account.type))}>
                {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
              </Badge>
            </div>
          </div>

          <div className="flex items-start gap-2 shrink-0">
            {/* Cuentas de inversión: mostrar ARS y USD por separado */}
            {isInvestment && !hasNoAssets && (
              <div className="text-right space-y-0.5">
                {hasARS && (
                  <div>
                    <p className="privacy-sensitive font-mono text-sm font-semibold text-foreground">
                      ${assetTotal!.ars.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground">valor ARS</p>
                  </div>
                )}
                {hasUSD && (
                  <div className={hasARS ? "border-t border-border/40 pt-0.5" : ""}>
                    <p className="privacy-sensitive font-mono text-sm font-semibold text-foreground">
                      US${assetTotal!.usd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground">valor USD</p>
                  </div>
                )}
              </div>
            )}
            {/* Cuentas estándar: saldo en moneda de la cuenta */}
            {!isInvestment && !isLegacy && balance !== undefined && (
              <div className="text-right">
                <p className={cn(
                  "privacy-sensitive font-mono text-sm font-semibold",
                  isCreditCard && balance < 0 ? "text-destructive" : "text-foreground",
                )}>
                  {balance < 0 ? "-" : ""}{account.currency === "USD" ? "US$" : "$"}{Math.abs(balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {isCreditCard
                    ? balance < 0 ? "deuda" : balance > 0 ? "a favor" : "saldada"
                    : "saldo"}{" "}
                  {account.currency}
                </p>
              </div>
            )}
            {!isViewer && !isLegacy && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                  <AccountForm
                    account={account}
                    trigger={
                      <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                        <Pencil className="mr-2 h-4 w-4" />
                        Editar
                      </DropdownMenuItem>
                    }
                  />
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => setDeleteDialogOpen(true)}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    {isAdmin ? "Eliminar" : "Solicitar eliminación"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
        {!account.impacts_balance && (
          <Badge variant="secondary" className="mt-3 text-[10px]">
            Excluida del balance
          </Badge>
        )}
      </Card>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isAdmin ? "¿Eliminar cuenta?" : "¿Solicitar eliminación?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isAdmin
                ? `Esta acción eliminará "${account.name}" permanentemente. Las transacciones asociadas quedarán sin cuenta asignada.`
                : `Se enviará una solicitud al administrador para eliminar "${account.name}".`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isAdmin ? "Eliminar" : "Enviar solicitud"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function AccountsList({ accounts, isAdmin, isViewer = false, balances = {}, assetTotals = {} }: AccountsListProps) {
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)

  const grouped = ACCOUNT_TYPE_ORDER.reduce<Record<string, Account[]>>((acc, type) => {
    const filtered = accounts.filter((a) => a.type === type)
    if (filtered.length > 0) acc[type] = filtered
    return acc
  }, {})

  if (accounts.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
        <p className="text-sm">No hay cuentas registradas.</p>
        <p className="mt-1 text-xs">Creá tu primera cuenta con el botón de arriba.</p>
      </div>
    )
  }

  return (
    <>
      <div className="space-y-6">
        {Object.entries(grouped).map(([type, typeAccounts]) => (
          <div key={type}>
            <h3 className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {ACCOUNT_TYPE_SECTION_LABELS[type]}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {typeAccounts.map((account) => (
                <AccountCard
                  key={account.id}
                  account={account}
                  isAdmin={isAdmin}
                  isViewer={isViewer}
                  balance={balances[account.id]}
                  assetTotal={assetTotals[account.id]}
                  onDetails={(a) => { setSelectedAccount(a); setDetailsOpen(true) }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <AccountDetailsModal
        account={selectedAccount}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        balance={selectedAccount?.type !== "investment" ? balances[selectedAccount?.id ?? ""] : undefined}
        assetTotal={selectedAccount?.type === "investment" ? assetTotals[selectedAccount?.id ?? ""] : undefined}
      />
    </>
  )
}

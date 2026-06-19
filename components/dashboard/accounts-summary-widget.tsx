import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ArrowRight } from "lucide-react"
import { cn, getAccountTypeBadgeStyle } from "@/lib/utils"
import type { Account } from "@/lib/types"

interface AccountWithBalance extends Account {
  balance: number
}

interface AccountsSummaryWidgetProps {
  accounts: AccountWithBalance[]
}

export function AccountsSummaryWidget({ accounts }: AccountsSummaryWidgetProps) {
  // Inversión se muestra en /activos — solo mostrar cuentas líquidas aquí
  const includedAccounts = accounts.filter((a) => a.impacts_balance && a.type !== "investment" && a.type !== "legacy")
  if (includedAccounts.length === 0) return null

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium">Cuentas</CardTitle>
        <Link
          href="/cuentas"
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          Ver todas <ArrowRight className="h-3 w-3" />
        </Link>
      </CardHeader>
      <CardContent className="space-y-2">
        {includedAccounts.slice(0, 5).map((account) => {
          const isCreditCard = account.type === "credit_card"
          const currencySymbol = account.currency === "USD" ? "US$" : "$"
          const isDebt = isCreditCard && account.balance < 0

          return (
            <div key={account.id} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: account.color }}
                />
                <span className="privacy-sensitive truncate text-sm">{account.name}</span>
                {!account.is_active && (
                  <Badge variant="outline" className="hidden md:inline-flex h-4 text-[9px]">
                    Inactiva
                  </Badge>
                )}
                <Badge className={cn("hidden sm:inline-flex text-[10px] h-4 shrink-0", getAccountTypeBadgeStyle(account.type))}>
                  {account.currency}
                </Badge>
              </div>
              <span className={cn(
                "privacy-sensitive font-mono text-sm font-medium tabular-nums shrink-0",
                isDebt ? "text-destructive" : "text-foreground",
              )}>
                {account.balance < 0 ? "-" : ""}{currencySymbol}{Math.abs(account.balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </span>
            </div>
          )
        })}
        {includedAccounts.length > 5 && (
          <p className="text-xs text-muted-foreground pt-1">
            +{includedAccounts.length - 5} cuentas más
          </p>
        )}
      </CardContent>
    </Card>
  )
}

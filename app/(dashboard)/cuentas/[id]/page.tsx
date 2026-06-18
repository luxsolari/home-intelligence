import { notFound } from "next/navigation"
import Link from "next/link"
import { Header } from "@/components/layout/header"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ArrowLeft } from "lucide-react"
import { getAccounts, getAccountBalance, getAccountTransactions, getAccountAssetTotal } from "@/lib/actions/accounts"
import { getSetting } from "@/lib/actions/settings"
import { cn, getAccountTypeBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { ACCOUNT_TYPE_LABELS } from "@/components/cuentas/account-form"

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function CuentaDetailPage({ params }: PageProps) {
  const { id } = await params

  const [accountsResult, userTimezoneSetting] = await Promise.all([
    getAccounts(),
    getSetting("user_timezone"),
  ])

  const timezone = userTimezoneSetting || DEFAULT_TIMEZONE
  const account = accountsResult.data?.find((a) => a.id === id)

  if (!account) notFound()

  const isInvestment = account.type === "investment"
  const isCreditCard = account.type === "credit_card"

  const [balanceResult, txResult, assetTotal] = await Promise.all([
    getAccountBalance(id),
    getAccountTransactions(id),
    isInvestment ? getAccountAssetTotal(id) : Promise.resolve({ ars: 0, usd: 0 }),
  ])
  const currencySymbol = account.currency === "USD" ? "US$" : "$"
  const balance = balanceResult.balance

  const allTransactions = [...txResult.charges, ...txResult.payments].sort((a, b) => {
    const dateA = (a.transaction_occurred_at as string) || `${a.transaction_date as string}T00:00:00`
    const dateB = (b.transaction_occurred_at as string) || `${b.transaction_date as string}T00:00:00`
    return dateB.localeCompare(dateA)
  })

  return (
    <div className="flex flex-col">
      <Header
        title={account.name}
        subtitle={ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
      >
        <Button variant="outline" size="sm" asChild>
          <Link href="/cuentas">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Volver
          </Link>
        </Button>
      </Header>

      <div className="space-y-6 p-6">
        {/* Resumen de la cuenta */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {isInvestment ? (
            /* Inversión: mostrar ARS y USD por separado */
            <>
              <Card className="p-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Valor activos ARS</p>
                  <p className="privacy-sensitive font-mono text-2xl font-bold">
                    ${assetTotal.ars.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">ARS</span>
                  </p>
                </div>
              </Card>
              <Card className="p-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Valor activos USD</p>
                  <p className="privacy-sensitive font-mono text-2xl font-bold">
                    US${assetTotal.usd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">USD</span>
                  </p>
                </div>
              </Card>
            </>
          ) : (
            <Card className="p-4">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">
                  {isCreditCard
                    ? balance < 0 ? "Deuda actual" : balance > 0 ? "Crédito a favor" : "Tarjeta saldada"
                    : "Saldo actual"}
                </p>
                <p className={cn(
                  "privacy-sensitive font-mono text-2xl font-bold",
                  isCreditCard && balance < 0 ? "text-destructive" : "",
                )}>
                  {balance < 0 ? "-" : ""}{currencySymbol}{Math.abs(balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">{account.currency}</span>
                </p>
              </div>
            </Card>
          )}
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Tipo</p>
              <Badge className={cn("text-sm", getAccountTypeBadgeStyle(account.type))}>
                {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
              </Badge>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Moneda principal</p>
              <p className="font-mono text-2xl font-bold">{account.currency}</p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Balance global</p>
              <Badge variant={account.impacts_balance ? "outline" : "secondary"}>
                {account.impacts_balance ? "Incluida" : "Excluida"}
              </Badge>
            </div>
          </Card>
        </div>

        {/* Listado de movimientos */}
        <Card>
          <div className="p-4 border-b">
            <h2 className="font-medium text-sm">
              {isCreditCard ? "Cargos y pagos" : "Movimientos"} ({allTransactions.length})
            </h2>
          </div>
          {allTransactions.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground text-sm">
              No hay movimientos registrados para esta cuenta.
            </div>
          ) : (
            <div className="divide-y">
              {allTransactions.map((tx) => {
                const isIncoming = tx.destination_account_id === id
                const amountValue = account.currency === "USD"
                  ? Number(tx.amount_usd_oficial ?? 0)
                  : Number(tx.amount_ars ?? 0)
                const isPositive = tx.transaction_type === "income" || isIncoming
                const category = tx.category as { name: string } | null
                const dateStr = (tx.transaction_occurred_at as string) || (tx.transaction_date as string)

                return (
                  <div key={tx.id as string} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <p className="privacy-sensitive truncate text-sm font-medium">
                        {tx.description as string}
                        {isIncoming && (
                          <Badge variant="outline" className="ml-2 text-[10px] h-4">Pago</Badge>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTimeInTZ(dateStr, timezone, {})}
                        {category?.name && <> · {category.name}</>}
                      </p>
                    </div>
                    <span className={cn(
                      "privacy-sensitive font-mono text-sm font-semibold tabular-nums shrink-0",
                      isPositive ? "text-income" : "text-expense",
                    )}>
                      {isPositive ? "+" : "-"}{currencySymbol}{Math.abs(amountValue).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

import { notFound } from "next/navigation"
import Link from "next/link"
import { Header } from "@/components/layout/navigation"
import { Card, Badge } from "@/components/ui/display"
import { Button } from "@/components/ui/form-basics"
import { ArrowLeft } from "lucide-react"
import { getAccounts, getAccountBalance, getAccountTransactions } from "@/features/accounts/actions"
import { getPageSize, getSetting } from "@/features/settings/actions"
import { Pagination } from "@/components/ui/pagination"
import { cn, ACCOUNT_TYPE_BADGE_CLASS } from "@/lib/utils"
import { DEFAULT_TIMEZONE, formatDateTimeInTZ } from "@/lib/date-utils"
import { getAccountTypeLabel } from "@/lib/constants"

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ page?: string; after?: string; [key: string]: string | string[] | undefined }>
}

export default async function CuentaDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const query = await searchParams
  const requestedPage = query.page && /^\d+$/.test(query.page) ? Number.parseInt(query.page, 10) : 1
  const baseParams = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (key === "page" || key === "after") continue
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) baseParams.append(key, item)
  }
  const baseHref = `/cuentas/${id}${baseParams.size ? `?${baseParams}` : ""}`

  const [accountsResult, userTimezoneSetting, pageSize] = await Promise.all([
    getAccounts(),
    getSetting("user_timezone"),
    getPageSize(),
  ])

  const timezone = userTimezoneSetting || DEFAULT_TIMEZONE
  const account = accountsResult.data?.find((a) => a.id === id)

  if (!account) notFound()

  const isCreditCard = account.type === "credit_card"

  const [balanceResult, txResult] = await Promise.all([
    getAccountBalance(id),
    getAccountTransactions(id, { page: requestedPage, pageSize }),
  ])
  const currencySymbol = account.currency === "USD" ? "US$" : "$"
  const balance = balanceResult.balance

  const allTransactions = txResult.transactions
  const totalCount = txResult.totalCount
  const currentPage = txResult.page
  const totalPages = Math.max(1, Math.ceil(totalCount / txResult.pageSize))
  const paginationControls = txResult.success ? (
    <Pagination
      page={currentPage}
      totalPages={totalPages}
      totalCount={totalCount}
      pageSize={txResult.pageSize}
      itemLabels={{ singular: "movimiento", plural: "movimientos" }}
      label="Páginas de movimientos"
      baseHref={baseHref}
    />
  ) : null

  return (
    <div className="flex flex-col">
      <Header
        title={account.name}
        subtitle={getAccountTypeLabel(account.type)}
      >
        <Button variant="outline" size="sm" asChild>
          <Link href="/cuentas">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Volver
          </Link>
        </Button>
      </Header>

      <div className="mx-auto w-full max-w-[1500px] space-y-8 p-4 sm:p-6 lg:p-8">
        <h2 className="tri-section-heading">01 — Estado de la cuenta</h2>
        {/* Resumen de la cuenta */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">
                {balanceResult.success && isCreditCard
                  ? balance < 0 ? "Deuda actual" : balance > 0 ? "Crédito a favor" : "Tarjeta saldada"
                  : "Saldo actual"}
              </p>
              {!balanceResult.success ? <p role="alert" className="text-sm text-destructive">{balanceResult.balanceKnown === false ? "Saldo desconocido. Revisá la fecha del saldo inicial y los movimientos sin fecha." : "No se pudo calcular el saldo. Actualizá la página para intentar de nuevo."}</p> : <p className={cn(
                "privacy-sensitive font-mono text-2xl font-bold",
                isCreditCard && balance < 0 ? "text-destructive" : "",
              )}>
                {balance < 0 ? "-" : ""}{currencySymbol}{Math.abs(balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                <span className="ml-1 text-sm font-normal text-muted-foreground">{account.currency}</span>
              </p>}
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Tipo</p>
              <Badge className={cn("text-sm", ACCOUNT_TYPE_BADGE_CLASS)}>
                {getAccountTypeLabel(account.type)}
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

        <h2 className="tri-section-heading">02 — Movimientos</h2>
        {paginationControls}
        <Card>
          <div className="p-4 border-b">
            <h2 className="font-medium text-sm">
              {isCreditCard ? "Cargos y pagos" : "Movimientos"} ({totalCount} en total)
            </h2>
          </div>
          {!txResult.success ? (
            <div role="alert" className="p-8 text-center text-destructive text-sm">
              No se pudieron cargar los movimientos. Actualizá la página para intentar de nuevo. {query.page && query.page !== "1" && <Link className="underline" href={baseHref}>Volver al inicio conservando los filtros</Link>}
            </div>
          ) : allTransactions.length === 0 ? (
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
                const date = typeof tx.transaction_date === "string" ? tx.transaction_date : null
                const dateStr = date && (typeof tx.transaction_occurred_at === "string" ? tx.transaction_occurred_at : date)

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
                        {dateStr ? formatDateTimeInTZ(dateStr, timezone, {}) : "Sin fecha"}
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
        {paginationControls}
      </div>
    </div>
  )
}

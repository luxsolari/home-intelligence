import { Suspense } from "react"
import { Header } from "@/components/layout/navigation"
import { TransactionsTable, TransactionsFilters } from "@/features/transactions/ui/transactions-list"
import { TransactionFormButton } from "@/features/transactions/ui/transaction-form-button"
import { getTransactionsPage, getLargeAmountThreshold } from "@/features/transactions/queries"
import { getCategories } from "@/features/transactions/categories"
import { getAllProfiles, getCurrentProfile } from "@/features/people/profiles"
import { getAccounts, getDayEndBalances } from "@/features/accounts/actions"
import { getLatestExchangeRates } from "@/features/market/actions"
import { getDataScope, getHouseholdTimezone, getPageSize } from "@/features/settings/actions"
import { getDatePartsInTZ } from "@/lib/date-utils"
import { normalizeSearchParam } from "@/features/transactions/search"
import { Pagination } from "@/components/ui/pagination"
import Link from "next/link"
import type { TransactionType } from "@/lib/types"
import { createClient } from "@/lib/supabase/server"
import { loadPartialBadges, loadPeriodBadges } from "@/features/transactions/partial-badges"
import { StatementDownload } from "@/features/transactions/ui/statement-download"

interface PageProps {
  searchParams: Promise<{
    year?: string
    month?: string
    type?: string
    category?: string
    createdBy?: string
    updatedBy?: string
    account?: string
    dateFrom?: string
    dateTo?: string
    showProjected?: string
    q?: string
    after?: string
    page?: string
    focus?: string
    [key: string]: string | string[] | undefined
  }>
}

export default async function TransaccionesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const [householdTimezone, pageSize] = await Promise.all([getHouseholdTimezone(), getPageSize()])
  const householdYear = getDatePartsInTZ(new Date(), householdTimezone).year
  const year = params.year ? Number.parseInt(params.year) : householdYear
  const month = params.month ? Number.parseInt(params.month) : undefined
  const type = params.type as TransactionType | undefined
  const categoryId = params.category
  const createdBy = params.createdBy
  const updatedBy = params.updatedBy
  const accountId = params.account
  const dateFrom = params.dateFrom
  const dateTo = params.dateTo
  const showProjected = params.showProjected === "true"
  const search = normalizeSearchParam(params.q)
  const requestedPage = params.page && /^\d+$/.test(params.page) ? Number.parseInt(params.page, 10) : 1

  const [transactionResult, categories, profiles, accountsResult, largeAmountThreshold, exchangeRatesResult, dataScope] = await Promise.all([
    getTransactionsPage({ year, month, type, categoryId, createdBy, updatedBy, accountId, dateFrom, dateTo, includeProjected: showProjected, includeUndated: true, search, page: requestedPage, pageSize, throwOnError: true })
      .then((result) => ({ success: true as const, transactions: result.transactions, totalCount: result.totalCount, page: result.page, pageSize: result.pageSize }))
      .catch((error: unknown) => ({ success: false as const, transactions: [], totalCount: 0, page: 1, pageSize, error: error instanceof Error ? error.message : null })),
    getCategories(),
    getAllProfiles(),
    getAccounts(),
    getLargeAmountThreshold(),
    getLatestExchangeRates(),
    getDataScope(),
  ])
  const transactions = transactionResult.transactions
  const totalCount = transactionResult.totalCount
  const currentPage = transactionResult.page
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const baseParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (key === "page" || key === "after") continue
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) baseParams.append(key, item)
  }
  // Keep a default period stable if the household crosses New Year between pages.
  if (!params.year) baseParams.set("year", String(year))
  const baseHref = `/transacciones${baseParams.size ? `?${baseParams}` : ""}`
  const accounts = accountsResult.data ?? []
  const statementProfile = await getCurrentProfile()
  const statementAccounts = statementProfile?.role === "admin" ? accounts
    : statementProfile?.role === "member" ? accounts.filter((account) => account.created_by === statementProfile.id) : []
  const exchangeRates = exchangeRatesResult.data ?? []

  // Focus is an independent, RLS-protected lookup, not an expansion of the
  // paginated result. Match getTransactions' creator policy for "mine".
  const focusRequested = params.focus !== undefined
  let focused: typeof transactions[number] | null = null
  if (typeof params.focus === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.focus)) {
    try {
      const profile = dataScope === "mine" ? await getCurrentProfile() : null
      if (dataScope !== "mine" || profile) {
        const supabase = await createClient()
        let query = supabase.from("transactions").select(`
          *, investment_transfer_provenance(transaction_id), transaction_fx_projection(ars, usd_oficial, usd_crypto),
          category:categories(id, name, type, color, icon, balance_deducting_default, is_savings_transfer),
          account:accounts!transactions_account_id_fkey(id, name, type, color, currency),
          destination_account:accounts!transactions_destination_account_id_fkey(id, name, type, color, currency),
          creator:profiles!transactions_created_by_fkey(full_name, avatar_color),
          updater:profiles!transactions_updated_by_fkey(full_name, avatar_color)
        `).eq("id", params.focus)
        if (dataScope === "mine" && profile) query = query.eq("created_by", profile.id)
        const { data, error } = await query.maybeSingle()
        if (!error && data) focused = data as typeof transactions[number]
      }
    } catch {
      // Invalid, missing, inaccessible and failed lookups share one message.
    }
  }

  // Resolve closing balances after the transaction query identifies visible dates.
  const visibleDates = [...new Set(transactions.map((transaction) => transaction.transaction_date).filter((date): date is string => typeof date === "string" && date.length > 0))]
  const dayBalances = await getDayEndBalances({ dates: visibleDates, accountId })
  // The dashboard's mine scope is account ownership; the list's mine scope is
  // creator. Intersect diagnostics with the already scoped visible rows below.
  const partialBadges = await loadPartialBadges(async (args) => {
    const supabase = await createClient()
    return supabase.rpc("partial_balance_diagnostics", args)
  }, dataScope === "mine")
  const periodBadges = await loadPeriodBadges(async (args) => {
    const supabase = await createClient()
    return supabase.rpc("partial_period_diagnostics", args)
  }, dataScope === "mine")
  const visiblePartialBadges = partialBadges.success
    ? Object.fromEntries(transactions.flatMap(({ id }) => partialBadges.badges[id] ? [[id, partialBadges.badges[id]]] : []))
    : {}
  const visiblePeriodBadges = periodBadges.success
    ? Object.fromEntries(transactions.flatMap(({ id }) => periodBadges.badges[id] ? [[id, periodBadges.badges[id]]] : []))
    : {}
  const paginationControls = transactionResult.success ? (
    <Pagination
      page={currentPage}
      totalPages={totalPages}
      totalCount={totalCount}
      pageSize={pageSize}
      itemLabels={{ singular: "movimiento", plural: "movimientos" }}
      label="Páginas de movimientos"
      baseHref={baseHref}
    />
  ) : null

  return (
    <div className="flex flex-col">
      <Header title="Transacciones" subtitle="Gestión de gastos, ingresos y transferencias" />

      <div className="w-full space-y-8 p-4 sm:p-6 lg:p-8">
        {statementAccounts.length > 0 && <StatementDownload accounts={statementAccounts} />}
        {focusRequested && <section aria-labelledby="movimiento-solicitado" className="space-y-3">
          <h2 id="movimiento-solicitado" className="tri-section-heading">Movimiento solicitado</h2>
          {focused ? <>
            <p>Este movimiento se muestra por separado, independientemente de los filtros y páginas del registro.</p>
            <p className="privacy-sensitive">Descripción: {focused.description || "Sin descripción"} · Fecha: {focused.transaction_date || "Sin fecha"}</p>
            <TransactionsTable selectionContext={JSON.stringify([dataScope, "focus", focused.id])} transactions={[focused]} categories={categories} accounts={accounts} largeAmountThreshold={largeAmountThreshold} exchangeRates={exchangeRates} partialBadges={partialBadges.success && partialBadges.badges[focused.id] ? { [focused.id]: partialBadges.badges[focused.id] } : {}} periodBadges={periodBadges.success && periodBadges.badges[focused.id] ? { [focused.id]: periodBadges.badges[focused.id] } : {}} />
          </> : <p role="status">El movimiento solicitado no está disponible o no tenés acceso.</p>}
          <Link href="/transacciones" className="underline">Volver al registro de movimientos</Link>
        </section>}
        <section aria-labelledby="transacciones-filtros" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
            <h2 id="transacciones-filtros" className="tri-section-heading min-w-0 sm:flex-1">01 — Consulta</h2>
            <TransactionFormButton categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
          </div>
          <Suspense fallback={<div className="h-24 animate-pulse bg-muted" />}>
            <TransactionsFilters
              categories={categories}
              profiles={profiles}
              accounts={accounts}
              householdYear={householdYear}
              showProjected={showProjected}
              resultCount={transactions.length}
            />
          </Suspense>
        </section>

        <section aria-labelledby="transacciones-registro" className="space-y-4">
          <h2 id="transacciones-registro" className="tri-section-heading">02 — Registro</h2>
          {dataScope === "mine" && (
            <p className="text-sm text-muted-foreground">La lista muestra los movimientos que registraste. Los saldos incluyen todos los movimientos de tus cuentas.</p>
          )}
          {!transactionResult.success && <p role="alert" className="border border-destructive p-4 text-sm text-destructive">
            No se pudieron cargar los movimientos. Actualizá la página para intentar de nuevo. {params.page && params.page !== "1" && <Link className="underline" href={baseHref}>Volver al inicio conservando los filtros</Link>}
          </p>}
          {!dayBalances.success && (
            <p role="alert" className="border border-destructive p-4 text-sm text-destructive">
              No se pudieron calcular los saldos diarios. Actualizá la página para intentar de nuevo.
            </p>
          )}
          {!partialBadges.success && <p role="alert" className="border border-destructive p-4 text-sm text-destructive">No se pudieron cargar las causas del saldo acumulado actual parcial del dashboard. Las etiquetas pueden faltar; actualizá la página para intentar de nuevo.</p>}
          {!periodBadges.success && <p role="alert" className="border border-destructive p-4 text-sm text-destructive">No se pudieron cargar las causas de períodos parciales del dashboard. Las etiquetas pueden faltar; actualizá la página para intentar de nuevo.</p>}
          {paginationControls}
          {transactionResult.success && <TransactionsTable
            selectionContext={JSON.stringify([dataScope, params])}
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            largeAmountThreshold={largeAmountThreshold}
            exchangeRates={exchangeRates}
            dayBalances={dayBalances.balances}
            partialBadges={visiblePartialBadges}
            periodBadges={visiblePeriodBadges}
            hasArs={dayBalances.hasArs}
            hasUsd={dayBalances.hasUsd}
          />}
          {paginationControls}
        </section>
      </div>
    </div>
  )
}

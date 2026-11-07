import { Header } from "@/components/layout/navigation"
import { getAccountsWithBalances } from "@/features/accounts/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { AccountForm, AccountsList } from "@/features/accounts/ui"
import { Card } from "@/components/ui/display"
import { AlertCircle } from "lucide-react"
import { getLatestExchangeRates } from "@/features/market/actions"

export default async function CuentasPage() {
  const [result, profile, exchangeRatesResult] = await Promise.all([
    getAccountsWithBalances(),
    getCurrentProfile(),
    getLatestExchangeRates(),
  ])

  if (!result.success) {
    return (
      <div className="flex flex-col">
        <Header title="Cuentas" subtitle="Gestioná tus cuentas financieras" />
        <div className="p-4 sm:p-6 lg:p-8">
          <Card className="border-destructive bg-card p-6">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-destructive" />
              <p className="text-foreground">{result.error || "Error al cargar las cuentas"}</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const { accounts, balances, balanceKnown } = result
  const unknownAccounts = accounts.filter((account) => balanceKnown[account.id] !== true)
  const isPartial = (items: typeof accounts) => items.some((account) => balanceKnown[account.id] !== true)
  const isAdmin = profile?.role === "admin"
  const isViewer = profile?.role === "viewer"
  const exchangeRates = exchangeRatesResult.data ?? []

  // Include liquid accounts inside the global balance perimeter.
  const includedAccounts = accounts.filter((a) => a.impacts_balance)
  const liquidAccounts = includedAccounts.filter((a) => a.type !== "credit_card")
  // Credit card debt exists even when an account is outside the global balance.
  const creditCardsARS = accounts.filter((a) => a.type === "credit_card" && a.currency === "ARS")
  const creditCardsUSD = accounts.filter((a) => a.type === "credit_card" && a.currency === "USD")

  const totalARS = liquidAccounts
    .filter((a) => a.currency === "ARS")
    .reduce((sum, a) => sum + (balances[a.id] ?? 0), 0)

  const totalUSD = liquidAccounts
    .filter((a) => a.currency === "USD")
    .reduce((sum, a) => sum + (balances[a.id] ?? 0), 0)

  const totalDebtARS = creditCardsARS.reduce((sum, a) => sum + Math.max(0, -(balances[a.id] ?? 0)), 0)
  const totalDebtUSD = creditCardsUSD.reduce((sum, a) => sum + Math.max(0, -(balances[a.id] ?? 0)), 0)

  return (
    <div className="flex flex-col">
      <Header title="Cuentas" subtitle="Gestioná tus cuentas financieras">
        {!isViewer && <AccountForm exchangeRates={exchangeRates} />}
      </Header>

      <div className="mx-auto w-full max-w-[1500px] space-y-10 p-4 sm:p-6 lg:p-8">
        <section aria-labelledby="cuentas-posicion" className="space-y-5">
          <h2 id="cuentas-posicion" className="tri-section-heading">01 — Posición líquida</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{isPartial(liquidAccounts.filter((a) => a.currency === "ARS")) ? "Parcial · subtotal conocido ARS" : "Total ARS"}</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${totalARS.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">ARS</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{isPartial(liquidAccounts.filter((a) => a.currency === "USD")) ? "Parcial · subtotal conocido USD" : "Total USD"}</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                US${totalUSD.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">USD</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{isPartial(creditCardsARS) ? "Parcial · deuda conocida ARS" : "Deuda tarjetas"}</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold text-destructive">
                ${totalDebtARS.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">ARS</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{isPartial(creditCardsUSD) ? "Parcial · deuda conocida USD" : "Deuda tarjetas USD"}</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold text-destructive">
                US${totalDebtUSD.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">USD</span>
              </p>
            </div>
          </Card>
          </div>
        </section>

        <section aria-labelledby="cuentas-directorio" className="space-y-5">
          <h2 id="cuentas-directorio" className="tri-section-heading">02 — Directorio de cuentas</h2>
          {unknownAccounts.length > 0 && <p role="status" className="text-sm text-muted-foreground">Saldo desconocido: {unknownAccounts.map((account) => `${account.name} (${account.currency})`).join(", ")}. Revisá la fecha del saldo inicial y los movimientos sin fecha.</p>}
          <AccountsList
            accounts={accounts.filter((a) => a.type !== "investment")}
            isAdmin={isAdmin}
            isViewer={isViewer}
            balances={balances}
            exchangeRates={exchangeRates}
          />
        </section>
      </div>
    </div>
  )
}

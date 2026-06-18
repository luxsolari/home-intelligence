import { Header } from "@/components/layout/header"
import { getAccountsWithBalances } from "@/lib/actions/accounts"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { AccountForm } from "@/components/cuentas/account-form"
import { AccountsList } from "@/components/cuentas/accounts-list"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"

export default async function CuentasPage() {
  const [result, profile] = await Promise.all([getAccountsWithBalances(), getCurrentProfile()])

  if (!result.success) {
    return (
      <div className="flex flex-col">
        <Header title="Cuentas" subtitle="Gestioná tus cuentas financieras" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">{result.error || "Error al cargar las cuentas"}</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const { accounts, balances, assetTotals } = result
  const isAdmin = profile?.role === "admin"
  const isViewer = profile?.role === "viewer"

  // Totales por moneda dentro del perímetro de balance.
  // Las cuentas de legado se excluyen: son backfill histórico y distorsionarían los totales.
  // Las cuentas de inversión se suman por separado usando el valor de los activos vinculados.
  const includedAccounts = accounts.filter((a) => a.impacts_balance && a.type !== "legacy")
  const liquidAccounts = includedAccounts.filter((a) => a.type !== "credit_card" && a.type !== "investment")
  const creditCardsARS = includedAccounts.filter((a) => a.type === "credit_card" && a.currency === "ARS")
  const creditCardsUSD = includedAccounts.filter((a) => a.type === "credit_card" && a.currency === "USD")
  const investmentAccounts = includedAccounts.filter((a) => a.type === "investment")

  const totalARS = liquidAccounts
    .filter((a) => a.currency === "ARS")
    .reduce((sum, a) => sum + (balances[a.id] ?? 0), 0)
    + investmentAccounts.reduce((sum, a) => sum + (assetTotals[a.id]?.ars ?? 0), 0)

  const totalUSD = liquidAccounts
    .filter((a) => a.currency === "USD")
    .reduce((sum, a) => sum + (balances[a.id] ?? 0), 0)
    + investmentAccounts.reduce((sum, a) => sum + (assetTotals[a.id]?.usd ?? 0), 0)

  const totalDebtARS = creditCardsARS.reduce((sum, a) => sum + Math.max(0, -(balances[a.id] ?? 0)), 0)
  const totalDebtUSD = creditCardsUSD.reduce((sum, a) => sum + Math.max(0, -(balances[a.id] ?? 0)), 0)

  return (
    <div className="flex flex-col">
      <Header title="Cuentas" subtitle="Gestioná tus cuentas financieras">
        {!isViewer && <AccountForm />}
      </Header>

      <div className="space-y-6 p-6">
        {/* Resumen */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total ARS</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${totalARS.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">ARS</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total USD</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                US${totalUSD.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">USD</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Deuda tarjetas</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold text-destructive">
                ${totalDebtARS.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">ARS</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Deuda tarjetas USD</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold text-destructive">
                US${totalDebtUSD.toLocaleString("es-AR", { minimumFractionDigits: 2 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">USD</span>
              </p>
            </div>
          </Card>
        </div>

        <AccountsList accounts={accounts} isAdmin={isAdmin} isViewer={isViewer} balances={balances} assetTotals={assetTotals} />
      </div>
    </div>
  )
}

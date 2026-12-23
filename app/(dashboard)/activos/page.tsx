import { InvestmentRequestProvider } from "@/features/investments/ui/operation-request"
import { Header } from "@/components/layout/navigation"
import { Card } from "@/components/ui/display"
import { AlertCircle } from "lucide-react"
import { getInvestmentOverview, getPortfolioValuationHistory } from "@/features/investments/actions/portfolio"
import { getAccounts } from "@/features/accounts/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { getMemberPermissions } from "@/features/settings/actions"
import { resolveEditMode } from "@/lib/permission-utils"
import { getCategories } from "@/features/transactions/categories"
import { ActivosClient, CarteraForm } from "@/features/investments/ui/overview"
import { AssetForm } from "@/features/investments/ui/asset-ui"
import type { Account } from "@/lib/types"

export default async function ActivosPage() {
  const [overviewResult, accountsResult, profile, valuationHistoryResult, activeCategories, permissionsResult] = await Promise.all([
    getInvestmentOverview(),
    getAccounts(),
    getCurrentProfile(),
    getPortfolioValuationHistory(),
    getCategories(),
    getMemberPermissions(),
  ])
  const expenseCategories = activeCategories.filter((category) => category.type === "expense")
  const incomeCategories = activeCategories.filter((category) => category.type === "income")

  const isAdmin = profile?.role === "admin"
  const isViewer = profile?.role === "viewer"
  const canDeleteOwnedAssetsDirectly = isAdmin || (
    profile?.role === "member"
    && resolveEditMode(profile.id, "asset", permissionsResult.data ?? []) === "allow"
  )
  const accounts = (accountsResult.data ?? []) as Account[]
  const investmentAccounts = accounts.filter((a) => a.type === "investment")

  if (!overviewResult.success || !overviewResult.data) {
    return (
      <div className="flex flex-col">
        <Header title="Activos" subtitle="Carteras de inversión y patrimonio" />
        <div className="p-4 sm:p-6 lg:p-8">
          <Card className="border-destructive bg-card p-6">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-destructive" />
              <p className="text-foreground">{overviewResult.error || "Error al cargar inversiones"}</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const investmentCashByAccount = Object.fromEntries(
    overviewResult.data.accounts.map((summary) => [
      summary.account.id,
      { ars: summary.cash_ars, usd: summary.cash_usd },
    ]),
  )

  return (
    <InvestmentRequestProvider key={profile?.id} actorId={profile?.id ?? null}><div className="flex flex-col">
      <Header title="Activos" subtitle="Carteras de inversión y patrimonio">
        {!isViewer && (
          <div className="flex gap-2">
            <CarteraForm />
            <AssetForm assets={overviewResult.data.assets} accounts={investmentAccounts} investmentCashByAccount={investmentCashByAccount} rates={overviewResult.data.rates} />
          </div>
        )}
      </Header>

      <div className="mx-auto w-full max-w-[1600px] space-y-8 p-4 sm:p-6 lg:p-8">
        <ActivosClient
          overview={overviewResult.data}
          accounts={accounts}
          currentUserId={profile?.id ?? null}
          isAdmin={isAdmin}
          isViewer={isViewer}
          canDeleteOwnedAssetsDirectly={canDeleteOwnedAssetsDirectly}
          valuationHistory={valuationHistoryResult.success ? valuationHistoryResult.data : []}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
        />
      </div>
    </div></InvestmentRequestProvider>
  )
}

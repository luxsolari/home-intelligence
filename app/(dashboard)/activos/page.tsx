import { Header } from "@/components/layout/header"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"
import { getInvestmentOverview, getPortfolioValuationHistory } from "@/lib/actions/investments"
import { getAccounts } from "@/lib/actions/accounts"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getCategories } from "@/lib/actions/categories"
import { ActivosClient } from "@/components/activos/activos-client"
import { CarteraForm } from "@/components/activos/cartera-form"
import { AssetForm } from "@/components/activos/asset-form"
import type { Account } from "@/lib/types"

export default async function ActivosPage() {
  const [overviewResult, accountsResult, profile, valuationHistoryResult, expenseCategories, incomeCategories] = await Promise.all([
    getInvestmentOverview(),
    getAccounts(),
    getCurrentProfile(),
    getPortfolioValuationHistory(),
    getCategories("expense"),
    getCategories("income"),
  ])

  const isAdmin = profile?.role === "admin"
  const isViewer = profile?.role === "viewer"
  const accounts = (accountsResult.data ?? []) as Account[]
  const investmentAccounts = accounts.filter((a) => a.type === "investment")

  if (!overviewResult.success || !overviewResult.data) {
    return (
      <div className="flex flex-col">
        <Header title="Activos" subtitle="Carteras de inversión y patrimonio" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">{overviewResult.error || "Error al cargar inversiones"}</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      <Header title="Activos" subtitle="Carteras de inversión y patrimonio">
        {!isViewer && (
          <div className="flex gap-2">
            <CarteraForm />
            <AssetForm accounts={investmentAccounts} />
          </div>
        )}
      </Header>

      <div className="space-y-6 p-6">
        <ActivosClient
          overview={overviewResult.data}
          accounts={accounts}
          currentUserId={profile?.id ?? null}
          isAdmin={isAdmin}
          isViewer={isViewer}
          valuationHistory={valuationHistoryResult.success ? valuationHistoryResult.data : []}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
        />
      </div>
    </div>
  )
}

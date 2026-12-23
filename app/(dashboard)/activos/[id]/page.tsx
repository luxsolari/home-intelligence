import { InvestmentRequestProvider } from "@/features/investments/ui/operation-request"
import Link from "next/link"
import { Header } from "@/components/layout/navigation"
import { Card } from "@/components/ui/display"
import { Button } from "@/components/ui/form-basics"
import { AlertCircle, ArrowLeft } from "lucide-react"
import { getInvestmentAccountDetail, getAccountValuationHistory } from "@/features/investments/actions/portfolio"
import { getInvestmentAccountHistoryPage } from "@/features/investments/actions/history"
import { getAccounts } from "@/features/accounts/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { getMemberPermissions, getPageSize } from "@/features/settings/actions"
import { resolveEditMode } from "@/lib/permission-utils"
import { getCategories } from "@/features/transactions/categories"
import { CarteraDetailClient } from "@/features/investments/ui/cartera-detail-client"
import type { Account } from "@/lib/types"

export default async function CarteraDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const historyPromise = getPageSize().then((pageSize) => getInvestmentAccountHistoryPage(id, { pageSize }))
  const [detailResult, accountsResult, profile, valuationHistoryResult, activeCategories, permissionsResult, historyResult] = await Promise.all([
    getInvestmentAccountDetail(id),
    getAccounts(),
    getCurrentProfile(),
    getAccountValuationHistory(id),
    getCategories(),
    getMemberPermissions(),
    historyPromise,
  ])
  const expenseCategories = activeCategories.filter((category) => category.type === "expense")
  const incomeCategories = activeCategories.filter((category) => category.type === "income")
  const transferCategories = activeCategories.filter((category) => category.type === "transfer")

  if (!detailResult.success || !detailResult.data) {
    return (
      <div className="flex flex-col">
        <Header title="Cartera" subtitle="Detalle de cartera de inversión" />
        <div className="p-4 sm:p-6 lg:p-8">
          <Card className="border-destructive bg-card p-6">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-destructive" />
              <p className="text-foreground">{detailResult.error || "Cartera no encontrada"}</p>
            </div>
          </Card>
          <Button asChild variant="ghost" size="sm" className="mt-4 gap-2">
            <Link href="/activos"><ArrowLeft className="h-4 w-4" /> Volver a Activos</Link>
          </Button>
        </div>
      </div>
    )
  }

  const accounts = (accountsResult.data ?? []) as Account[]
  const isAdmin = profile?.role === "admin"
  const canDeleteOwnedAssetsDirectly = isAdmin || (
    profile?.role === "member"
    && resolveEditMode(profile.id, "asset", permissionsResult.data ?? []) === "allow"
  )
  const canDeleteCarteraDirectly = isAdmin || (
    profile?.role === "member"
    && detailResult.data.summary.account.created_by === profile.id
    && resolveEditMode(profile.id, "account", permissionsResult.data ?? []) === "allow"
  )

  return (
    <InvestmentRequestProvider key={profile?.id} actorId={profile?.id ?? null}><div className="flex flex-col">
      <Header title={detailResult.data.summary.account.name} subtitle="Detalle de cartera de inversión">
        <Button asChild variant="ghost" size="sm" className="gap-2">
          <Link href="/activos"><ArrowLeft className="h-4 w-4" /> Activos</Link>
        </Button>
      </Header>
      <div className="mx-auto w-full max-w-[1600px] space-y-8 p-4 sm:p-6 lg:p-8">
        <CarteraDetailClient
          detail={detailResult.data}
          accounts={accounts}
          currentUserId={profile?.id ?? null}
          isAdmin={isAdmin}
          isViewer={profile?.role === "viewer"}
          canDeleteOwnedAssetsDirectly={canDeleteOwnedAssetsDirectly}
          canDeleteCarteraDirectly={canDeleteCarteraDirectly}
          valuationHistory={valuationHistoryResult.success ? valuationHistoryResult.data : []}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          transferCategories={transferCategories}
          initialHistory={historyResult}
        />
      </div>
    </div></InvestmentRequestProvider>
  )
}

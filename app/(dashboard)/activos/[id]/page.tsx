import Link from "next/link"
import { Header } from "@/components/layout/header"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AlertCircle, ArrowLeft } from "lucide-react"
import { getInvestmentAccountDetail, getAccountValuationHistory } from "@/lib/actions/investments"
import { getAccounts } from "@/lib/actions/accounts"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getCategories } from "@/lib/actions/categories"
import { CarteraDetailClient } from "@/components/activos/cartera-detail-client"
import type { Account } from "@/lib/types"

export default async function CarteraDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [detailResult, accountsResult, profile, valuationHistoryResult, expenseCategories, incomeCategories] = await Promise.all([
    getInvestmentAccountDetail(id),
    getAccounts(),
    getCurrentProfile(),
    getAccountValuationHistory(id),
    getCategories("expense"),
    getCategories("income"),
  ])

  if (!detailResult.success || !detailResult.data) {
    return (
      <div className="flex flex-col">
        <Header title="Cartera" subtitle="Detalle de cartera de inversión" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">{detailResult.error || "Cartera no encontrada"}</p>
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

  return (
    <div className="flex flex-col">
      <Header title={detailResult.data.summary.account.name} subtitle="Detalle de cartera de inversión">
        <Button asChild variant="ghost" size="sm" className="gap-2">
          <Link href="/activos"><ArrowLeft className="h-4 w-4" /> Activos</Link>
        </Button>
      </Header>
      <div className="space-y-6 p-6">
        <CarteraDetailClient
          detail={detailResult.data}
          accounts={accounts}
          currentUserId={profile?.id ?? null}
          isAdmin={profile?.role === "admin"}
          isViewer={profile?.role === "viewer"}
          valuationHistory={valuationHistoryResult.success ? valuationHistoryResult.data : []}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
        />
      </div>
    </div>
  )
}

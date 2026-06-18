import { redirect } from "next/navigation"

interface PageProps {
  searchParams: Promise<{ year?: string }>
}

export default async function BalanceMensualRedirect({ searchParams }: PageProps) {
  const params = await searchParams
  const year = params.year ? `&year=${params.year}` : ""
  redirect(`/balances?tab=mensual${year}`)
}

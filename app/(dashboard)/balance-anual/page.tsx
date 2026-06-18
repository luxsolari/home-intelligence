import { redirect } from "next/navigation"

export default function BalanceAnualRedirect() {
  redirect("/balances?tab=anual")
}

import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/lib/actions/profiles"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const accountId = searchParams.get("accountId")

  if (!accountId) {
    return Response.json({ error: "Missing accountId" }, { status: 400 })
  }

  const supabase = await createClient()
  const profile = await getCurrentProfile()

  if (!profile) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { data: account } = await supabase
    .from("accounts")
    .select("initial_balance")
    .eq("id", accountId)
    .maybeSingle()

  if (!account) {
    return Response.json({ error: "Account not found" }, { status: 404 })
  }

  const { data: assets } = await supabase
    .from("assets")
    .select("amount_usd")
    .eq("account_id", accountId)

  const deployed = assets?.reduce((sum, a) => sum + (a.amount_usd || 0), 0) || 0
  const available = Math.max(0, (account.initial_balance || 0) - deployed)

  return Response.json({ available, deployed, total: account.initial_balance })
}

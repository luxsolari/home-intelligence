// The diagnostic describes the dashboard's current cumulative balance, not
// the filtered transaction list or its daily closing balances.
const currencyLabels: Record<string, string> = {
  ars: "ARS",
  usd_oficial: "USD Oficial",
  usd_crypto: "USD Cripto",
}

type Diagnostic = { label: string; currency: string; kind: string; transaction_id: string | null }

export function partialBadgesByTransaction(rows: Diagnostic[]): Record<string, string[]> {
  const result: Record<string, string[]> = Object.create(null)
  for (const row of rows) {
    const currency = currencyLabels[row.currency]
    if (row.label !== "current" || row.kind !== "transaction" || !row.transaction_id || !currency) continue
    const labels = result[row.transaction_id] ??= []
    if (!labels.includes(currency)) labels.push(currency)
  }
  return { ...result }
}

export async function loadPartialBadges(
  rpc: (args: { p_year: null; p_month: null; p_mine: boolean }) => PromiseLike<{ data: unknown; error: unknown }>,
  mine: boolean,
): Promise<{ success: true; badges: Record<string, string[]> } | { success: false }> {
  try {
    const { data, error } = await rpc({ p_year: null, p_month: null, p_mine: mine })
    if (error || !Array.isArray(data) || !data.every((row) => row && typeof row.label === "string" && typeof row.currency === "string" && typeof row.kind === "string" && (row.transaction_id === null || typeof row.transaction_id === "string"))) return { success: false }
    return { success: true, badges: partialBadgesByTransaction(data) }
  } catch {
    return { success: false }
  }
}

const periodLabels: Record<string, string> = {
  current: "Período actual", previous: "Período anterior",
  scheduled: "Programado del período actual", year: "Año actual",
}

export async function loadPeriodBadges(
  rpc: (args: { p_year: null; p_month: null; p_mine: boolean }) => PromiseLike<{ data: unknown; error: unknown }>,
  mine: boolean,
): Promise<{ success: true; badges: Record<string, string[]> } | { success: false }> {
  try {
    const { data, error } = await rpc({ p_year: null, p_month: null, p_mine: mine })
    if (error || !Array.isArray(data) || !data.every((row) => row && typeof row.label === "string" && typeof row.currency === "string" && (row.transaction_id === null || typeof row.transaction_id === "string"))) return { success: false }
    const badges: Record<string, string[]> = Object.create(null)
    for (const row of data) {
      if (!Object.hasOwn(periodLabels, row.label) || !Object.hasOwn(currencyLabels, row.currency)) continue
      const period = periodLabels[row.label], currency = currencyLabels[row.currency]
      if (!period || !currency || !row.transaction_id) continue
      const labels = badges[row.transaction_id] ??= []
      const label = `${period} · ${currency}`
      if (!labels.includes(label)) labels.push(label)
    }
    return { success: true, badges: { ...badges } }
  } catch { return { success: false } }
}

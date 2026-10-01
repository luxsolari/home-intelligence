/** Columns an edit request may change, per resource. Mirrors the update payloads
 * built by the transaction, subscription, account and history-correction actions.
 * Approval applies the payload to the row, so anything not listed here (owners,
 * account links, flags the review screen does not show) must never reach it. */
export type EditableResource = "transaction" | "subscription" | "account" | "asset"

const TRANSACTION_FIELDS = [
  "category_id", "description", "amount_ars", "amount_usd_oficial", "amount_usd_crypto",
  "transaction_type", "is_balance_deducting", "transfer_direction", "transaction_date",
  "transaction_occurred_at", "month", "year", "notes", "account_id", "destination_account_id",
  "updated_by", "updated_at",
] as const

const SUBSCRIPTION_FIELDS = [
  "service_name", "category", "description", "cost_usd", "cost_ars", "period", "payment_method",
  "renewal_date", "renewal_at", "status", "is_shared", "trial_end_date", "trial_end_at",
] as const

const ACCOUNT_FIELDS = [
  "name", "type", "currency", "initial_balance", "initial_balance_date", "impacts_balance",
  "color", "icon", "is_active", "notes", "updated_by", "updated_at",
] as const

/** No action queues asset edits; investment assets change through RPCs. */
const ASSET_FIELDS = [] as const

export const EDITABLE_FIELDS: Record<EditableResource, readonly string[]> = {
  transaction: TRANSACTION_FIELDS,
  subscription: SUBSCRIPTION_FIELDS,
  account: ACCOUNT_FIELDS,
  asset: ASSET_FIELDS,
}

/** Keys of `data` that the resource does not allow an edit request to change. */
export function findDisallowedFields(resource: EditableResource, data: Record<string, unknown>): string[] {
  const allowed = new Set(EDITABLE_FIELDS[resource])
  return Object.keys(data).filter((key) => !allowed.has(key))
}

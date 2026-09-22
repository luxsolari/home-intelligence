// Fixed UUID for the system placeholder profile.
//
// No longer absorbs anything: deactivateUser retains the real profile row so
// created_by keeps pointing at the departed member (TD-001). The placeholder
// still owns rows orphaned BEFORE that change, whose original created_by was
// overwritten in place and cannot be recovered, so it stays — and the admin
// "mine" scope filters in lib/actions/transactions.ts still include it so
// those rows remain visible.
export const DELETED_USER_PLACEHOLDER_ID = "00000000-0000-0000-0000-000000000001"

// Fixed UUID for the lazily-provisioned "Patrimonio" holder cartera. Illiquid /
// physical assets (real estate, gold, collectibles) that aren't tied to a
// platform attach here. Created on demand the first time such an asset is added.
export const PATRIMONIO_ACCOUNT_ID = "00000000-0000-0000-0000-0000000000a0"

// Global setting keys written by the first-run setup flow. SETUP_COMPLETED_KEY
// is what closes that flow: until it is set the wizard is resumable, and once
// it is, /auth/setup redirects away.
export const SETUP_COMPLETED_KEY = "setup_completed"
export const HOUSEHOLD_NAME_KEY = "household_name"
export const TIMEZONE_KEY = "user_timezone"

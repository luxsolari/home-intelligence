// Fixed UUID for the system placeholder profile that absorbs records from deleted users.
// Used in admin "mine" scope filters and in deleteUser() reassignment logic.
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

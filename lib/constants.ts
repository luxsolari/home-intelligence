// Fixed UUID for the system placeholder profile that absorbs records from deleted users.
// Used in admin "mine" scope filters and in deleteUser() reassignment logic.
export const DELETED_USER_PLACEHOLDER_ID = "00000000-0000-0000-0000-000000000001"

// Fixed UUID for the lazily-provisioned "Patrimonio" holder cartera. Illiquid /
// physical assets (real estate, gold, collectibles) that aren't tied to a
// platform attach here. Created on demand the first time such an asset is added.
export const PATRIMONIO_ACCOUNT_ID = "00000000-0000-0000-0000-0000000000a0"

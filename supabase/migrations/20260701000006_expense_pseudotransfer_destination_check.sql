SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Expense "pseudotransfers" — table-level CHECK fix. Migration
-- 20260701000005 relaxed the validate_transaction_account_semantics()
-- trigger, but missed this separate CHECK constraint on `transactions`
-- (added in 20260617000007), which still hard-required
-- transaction_type = 'transfer' whenever destination_account_id was set.
-- Widen it to also allow 'expense' (the category-level compatibility
-- checks already live in the trigger + validateTransactionAccountSelection).
-- ═══════════════════════════════════════════════════════════════════

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_destination_requires_transfer_check;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_destination_requires_transfer_check
  CHECK (
    destination_account_id IS NULL
    OR transaction_type IN ('transfer', 'expense')
  );

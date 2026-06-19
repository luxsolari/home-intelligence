# Savings, Investment Allocation, and Multi-Currency Design

**Date:** 2026-06-19
**Status:** Approved

## Goal

Separate liquid savings from deployable investment portfolios, make transfers
type-safe, prevent asset over-allocation, make portfolio closure reversible,
and standardize multi-currency amount entry across financial forms.

## Account taxonomy

### Savings accounts

- New first-class account type: `savings`.
- Managed from `/cuentas`.
- Hold cash only and cannot own assets.
- Default to `impacts_balance = true`.
- Eligible only for the savings transfer category pair.

### Investment accounts

- Continue to use account type `investment`.
- Managed from `/activos`.
- Hold undeployed cash plus linked asset positions.
- Default to `impacts_balance = false`.
- Eligible only for the investment-account transfer category pair.

### Type conversion

- `investment → savings` is allowed only when the account has no linked assets
  and no deployment transactions.
- `savings → investment` is allowed at any time, preserves cash/history, moves
  the account to `/activos`, and defaults `impacts_balance` to false.
- Conversion uses the existing member edit-approval workflow.

## Transfer categories

Four built-in internal-transfer categories exist:

- `Transf. a Ahorros`: destination must be `savings`.
- `Transf. desde Ahorros`: origin must be `savings`.
- `Transf. a Cta. Inversión`: destination must be `investment`.
- `Transf. desde Cta. Inversión`: origin must be `investment`.

Categories carry both optional origin and destination account-type constraints.
The transaction UI, server actions, imports, and PostgreSQL trigger enforce the
same constraints.

## Portfolio lifecycle

- Closing a portfolio requires confirmation that new transfers and asset links
  will be blocked.
- Closed portfolios remain visible with complete history.
- Their action changes to `Reabrir cartera`.
- Reopen follows the same account-edit approval workflow as close/edit.
- Delete remains the only irreversible portfolio action.

## Asset deployment allocation

- Linked assets deploy cash only in the portfolio's native currency.
- ARS portfolio: `amount_ars` is the deployment amount.
- USD portfolio: `amount_usd` is the deployment amount.
- The form shows a slider and synchronized manual input.
- It displays available cash, amount to deploy, and remaining cash.
- The slider maximum is the current undeployed native-currency balance.
- Unlinked assets retain free manual valuation entry.
- The secondary currency remains an informative valuation and does not consume
  portfolio cash.
- PostgreSQL rejects a new link or portfolio reassignment when native-currency
  deployment exceeds available cash, preventing concurrent over-allocation.
- Editing value while the asset remains in the same portfolio does not change
  historical deployment cost or consume additional cash.

## Shared multi-currency amounts

Relevant forms use one shared three-field model:

- ARS
- USD Oficial
- USD Crypto

Behavior:

- Editing any field makes it the source and recalculates all unpinned fields.
- ARS → USD uses sell rates.
- USD → ARS uses buy rates.
- Conversion between USD Oficial and USD Crypto goes through ARS.
- Users can override any prefilled field; overridden values become pinned.
- Pinned values remain fixed when another source changes.
- Effective rates are displayed from the actual entered values.
- Reset restores market-rate calculation.
- Existing records reopen with stored amounts pinned when they materially differ
  from current market conversion.
- Submitted records store entered amounts, not calculated rate metadata.
- Account-native currency remains authoritative for balance checks.

Applies to:

- Regular transactions
- Projected transactions and projection confirmation
- Internal transfers
- Asset creation/deployment
- Account opening balances and future account adjustments

## Validation and testing

- Account-type constraints are enforced in UI, server actions, imports, and DB.
- Savings accounts cannot link assets.
- Portfolio close/reopen and conversion honor member approval permissions.
- Deployment allocation is capped in UI and atomically enforced in DB.
- Tests cover taxonomy, transfer endpoint filtering, conversion restrictions,
  close/reopen, slider allocation math, concurrent cash caps, bidirectional
  conversion, pinned overrides, and effective-rate calculation.

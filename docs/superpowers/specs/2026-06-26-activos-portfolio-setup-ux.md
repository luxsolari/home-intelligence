# Activos Portfolio Setup & Asset Form UX Overhaul

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Streamline initial portfolio setup and asset management in /activos by simplifying forms, improving amount visibility, and consolidating legacy crypto input fields.

**Architecture:** Two-step portfolio creation (quick dialog → detail page with health card) with inline asset editing via side panels. Consolidated "Amount & Ticker" input replaces legacy multiple crypto fields. Portfolio health card provides persistent visibility of cash vs. deployed amounts.

**Tech Stack:** Next.js App Router, React 19, TypeScript, Zod validation, shadcn/ui (Dialog, Sheet), Supabase RLS.

---

## Portfolio Creation & Detail Page

### Current State Problem
- Portfolio creation and asset setup feel disconnected
- Users can't see how much cash is deployed vs. available
- No guidance on initial distribution after portfolio is created

### New Flow
1. **Portfolio Creation Dialog** (modal)
   - Single input: portfolio name
   - "Create" button → redirects to detail page
   - Quick and frictionless

2. **Portfolio Detail Page** (new route: `/activos/[id]`)
   - Header: portfolio name, edit button (name only), menu (rebalance, close, delete)
   - **Portfolio Health Card** (prominent, full width):
     - Metric row: Total portfolio value (USD | ARS)
     - Visual bar: Cash available (% of total) vs. Deployed (% of total)
     - Metric row: Available to deploy (USD | ARS)
     - Color coding: deployed = primary, available = muted
   - **Assets Section** (below health card):
     - Card/table list of all assets
     - Each asset shows: name, type, ticker (if crypto), amount, current value (USD + ARS)
     - Edit button (opens side panel) + delete button
   - **Add Asset Button** (prominent, floating or sticky)
     - Opens asset side panel in "create" mode

### Implementation
- New file: `app/(dashboard)/activos/[id]/page.tsx` (portfolio detail)
- New component: `components/activos/portfolio-health-card.tsx`
- New component: `components/activos/assets-section.tsx`
- Modify: `components/activos/portfolio-form.tsx` to auto-redirect to detail page
- Server action: `getPortfolioDetail(portfolioId)` fetches portfolio + assets + balances

---

## Simplified Asset Form (Side Panel)

### Current State Problem
- Multiple input fields for crypto assets (ticker, quantity, amount_usd, amount_ars) inherited from older implementations
- Users confused about which field to fill
- Form shows all fields regardless of asset type (email address syndrome)
- "reserva" account type still in selector (legacy, should be gone after v0.9.1 savings rename)

### New Form Structure
**Single Side Panel** (`components/activos/asset-form-panel.tsx`) for both create and edit:

1. **Name** (required, text input)
2. **Asset Type** (required, radio or select: Crypto | Stocks | Savings | Other)
3. **Conditional Section** (changes based on asset_type):
   - **Crypto:**
     - `Amount & Ticker` (consolidated input, e.g., "100 BTC" or "0.5 ETH")
     - Auto-parses string and extracts quantity + ticker
     - Optional: Manual USD/ARS override (expandable "Set Custom Values")
   - **Stocks:**
     - Amount (USD)
     - Ticker (optional, for reference)
     - Optional: Manual ARS override
   - **Savings/Other:**
     - Amount USD
     - Amount ARS
     - (No ticker)
4. **Platform** (optional, expandable "Advanced")
5. **Notes** (optional, expandable "Advanced")
6. **Account selector** (auto-filled to current portfolio, read-only in side panel context)

**Removed Fields:**
- `deployment_amount_native` (deprecated, no longer used in logic)
- "reserva" account type from selector

**Parser for "Amount & Ticker":**
```
Input: "100 BTC" → { quantity: 100, ticker: "BTC", amount_usd: resolved via crypto prices }
Input: "0.5 ETH" → { quantity: 0.5, ticker: "ETH", amount_usd: resolved via crypto prices }
Input: "50000" → { quantity: null, ticker: null, amount_usd: 50000 }
```

### Implementation
- New file: `components/activos/asset-form-panel.tsx` (replaces modal, uses Sheet from shadcn)
- Modify: `lib/actions/assets.ts` schema to add `amountAndTicker?: string` parsing
- New helper: `lib/crypto-amount-parser.ts` for "100 BTC" → {quantity, ticker}
- Remove from form: `deployment_amount_native` (Zod schema + component)
- Filter accounts: only `type === "investment"` in account selector

---

## Rebalancing & Adjustment Tools

### Inline Asset Edits
- Click "Edit" on any asset → opens side panel in "edit" mode
- Form pre-fills with current values
- Save → updates asset immediately, Health Card recalculates

### Rebalance Mode (Menu Option)
- Accessible via portfolio menu (three-dot icon in header)
- Opens a dedicated modal with:
  - List of all assets with **sliders** (0–100% of portfolio)
  - Total allocation display: "X% deployed, Y% available"
  - Enforces total ≤ 100%
  - Preview mode: show what new amounts would be
  - Save → atomically updates all assets, recalculates Health Card
- Useful for rebalancing existing portfolios without editing each asset individually

### Retroactive Adjustment (Future, Form-Ready)
- Small "Set Date" toggle in asset edit panel (disabled for now, ready to implement)
- When toggled on: date picker appears, allows setting amount for a past date
- Stored separately (not implemented yet, but schema ready)
- Visible in asset detail/history (future feature)

---

## Code Changes Summary

### Server-Side (`lib/actions/assets.ts`)
- **Zod schema:** Remove `deployment_amount_native` field
- **Add to schema:** `amountAndTicker?: string` (optional, for crypto consolidation)
- **New helper function:** `parseAmountAndTicker(input: string)` → `{ quantity: number | null, ticker: string | null }`
- **createAsset / updateAsset:** Parse `amountAndTicker` before insert/update, resolve amounts via crypto prices API

### Client-Side (`components/activos/`)
- **New component:** `portfolio-health-card.tsx` (visual bars, totals, availability)
- **New component:** `assets-section.tsx` (list of assets with edit/delete)
- **New component:** `asset-form-panel.tsx` (side panel, consolidated form, context-aware for create/edit)
- **New component:** `rebalance-mode.tsx` (modal with sliders)
- **Modify:** `portfolio-form.tsx` (quick create dialog → redirect to detail)
- **Modify:** `portfolio-detail-menu.tsx` (new menu: rebalance, close, delete)
- **Remove:** All references to `deployment_amount_native` in form components

### Routes
- **New:** `app/(dashboard)/activos/[id]/page.tsx` (portfolio detail page)
- **Modify:** `app/(dashboard)/activos/page.tsx` (portfolio list, might simplify if detail page becomes primary)

### Database
- **No schema changes** (only form layer deprecates `deployment_amount_native`)
- **Keep:** `ticker`, `quantity` columns (DB stores them separately, form consolidates them)

---

## Testing Strategy

### Unit Tests (`lib/**/*.test.ts`)
- `parseAmountAndTicker()` edge cases: "100 BTC", "0.5 ETH", "50000", invalid inputs
- Portfolio health calculations: deployed + available = total

### Manual Testing
1. Create new portfolio (quick dialog)
2. Land on detail page, see Portfolio Health Card
3. Add crypto asset via "Amount & Ticker" ("100 BTC")
4. Verify ticker + quantity stored, amount resolved from crypto prices
5. Edit asset, verify side panel pre-fills correctly
6. Add non-crypto asset (savings), verify ticker field hidden
7. Test Rebalance Mode: adjust sliders, see totals update
8. Verify account selector only shows investment accounts (no reserva)
9. Edit portfolio name via header edit button
10. Delete asset, see Health Card recalculate

---

## Success Criteria

✅ Portfolio setup is two-step: create (quick) → detail page (complete)  
✅ Portfolio health (cash vs. deployed) is always visible  
✅ Asset form is simpler: crypto uses single "Amount & Ticker" input  
✅ No "reserva" account type in selectors  
✅ Rebalance mode available for quick multi-asset adjustments  
✅ All existing tests pass, new crypto parser tests added  
✅ TypeScript strict mode — no `any` types  

---

## Migration Notes

**Existing Portfolios:** No data migration needed. `deployment_amount_native` field remains in DB but unused in form/logic. Can be deprecated in a future cleanup.

**User-Facing:** New portfolio creation uses detail page flow. Existing portfolios continue to work; clicking portfolio card navigates to new detail page (backward compatible).

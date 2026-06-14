# UI Polish Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix layout, overflow, and alignment issues across 20+ components by enforcing consistent patterns for badges, cards, tables, and forms.

**Architecture:** 
- Phase 1: Fix UI primitives (Badge component) to provide global truncation support
- Phase 2: Apply fixes to high-visibility tables and panels (transactions, exchange rates)
- Phase 3: Update card-based layouts to match KPI card equal-height pattern
- Phase 4: Polish forms, modals, and admin components
- Each phase results in a clean git commit with related changes grouped logically

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, shadcn/ui components

---

## File Structure Overview

### Priority 1: Foundation & Critical Components
```
components/ui/badge.tsx                           ← Add truncation support (global impact)
components/transactions/transactions-table.tsx    ← Fix badge/text overflow
components/dashboard/exchange-rates-panel.tsx     ← Apply equal-height card pattern
```

### Priority 2: Important Tables & Panels
```
components/activos/assets-compact-row.tsx         ← Add text truncation
components/suscripciones/subscriptions-compact-row.tsx ← Add text truncation
components/dashboard/balance-summary.tsx          ← Apply card layout pattern
components/dashboard/assets-summary.tsx           ← Fix icon alignment
components/dashboard/recent-transactions.tsx      ← Fix card heights + badges
```

### Priority 3: Forms & Modals
```
components/transactions/transaction-form.tsx      ← Label wrapping, responsive
components/transactions/transaction-details-modal.tsx ← Content overflow fixes
components/activos/asset-form.tsx                 ← Form field alignment
components/activos/asset-details-modal.tsx        ← Modal content layout
components/suscripciones/subscription-form.tsx    ← Form field alignment
components/suscripciones/subscription-details-modal.tsx ← Modal content layout
```

### Priority 4: Admin & Polish
```
components/admin/users-management.tsx             ← Table truncation
components/admin/pending-requests.tsx             ← Content wrapping
components/admin/pending-edits-section.tsx        ← Content wrapping
components/dashboard/veraz-alert.tsx              ← Text wrapping
components/suscripciones/renewal-alert-banner.tsx ← Banner text wrapping
```

---

## PHASE 1: Foundation Fixes (Priority 1)

### Task 1.1: Update Badge Component for Truncation Support

**Files:**
- Modify: `components/ui/badge.tsx`

**Context:** The Badge component currently uses `w-fit whitespace-nowrap overflow-hidden` which prevents text from wrapping. We need to support truncation while maintaining backward compatibility.

- [ ] **Step 1: Read the current Badge component**

Run: `cat components/ui/badge.tsx`

Expected output shows badgeVariants with `whitespace-nowrap overflow-hidden`.

- [ ] **Step 2: Update badgeVariants to support max-width**

Replace in `components/ui/badge.tsx`:

```tsx
const badgeVariants = cva(
  'inline-flex items-center justify-center border px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.12em] w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] transition-colors overflow-hidden',
```

With:

```tsx
const badgeVariants = cva(
  'inline-flex items-center justify-center border px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.12em] shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] transition-colors overflow-hidden',
```

(Remove `w-fit whitespace-nowrap` to allow text wrapping via external classes)

- [ ] **Step 3: Verify the change**

Run: `grep -n "inline-flex items-center" components/ui/badge.tsx | head -3`

Expected: Line should show updated badgeVariants without `w-fit whitespace-nowrap` in the base class

- [ ] **Step 4: Commit**

```bash
git add components/ui/badge.tsx
git commit -m "refactor: badge component support truncation via external classes"
```

---

### Task 1.2: Fix Transaction Table - Category Badge & Description Overflow

**Files:**
- Modify: `components/transactions/transactions-table.tsx:222-234`

**Context:** Category badges can expand beyond column width. Description text with long strings breaks layout.

- [ ] **Step 1: Fix category badge truncation (line 222-230)**

Replace:

```tsx
<TableCell>
  {transaction.category ? (
    <Badge variant="outline" className="font-normal text-xs">
      {transaction.category.name}
    </Badge>
  ) : (
    <span className="text-muted-foreground">-</span>
  )}
</TableCell>
```

With:

```tsx
<TableCell>
  {transaction.category ? (
    <Badge variant="outline" className="font-normal text-xs truncate max-w-[140px]">
      {transaction.category.name}
    </Badge>
  ) : (
    <span className="text-muted-foreground">-</span>
  )}
</TableCell>
```

- [ ] **Step 2: Fix description text overflow (line 214-221)**

Replace:

```tsx
<TableCell className="privacy-sensitive font-medium text-sm">
  {transaction.description}
  {transaction.is_projected && (
    <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[0.6rem] font-bold text-violet-500">
      ● Proy.
    </span>
  )}
</TableCell>
```

With:

```tsx
<TableCell className="privacy-sensitive font-medium text-sm max-w-[300px] truncate">
  {transaction.description}
  {transaction.is_projected && (
    <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[0.6rem] font-bold text-violet-500">
      ● Proy.
    </span>
  )}
</TableCell>
```

- [ ] **Step 3: Fix type badge styling (line 231-235)**

Replace:

```tsx
<TableCell>
  <Badge variant="outline" className={cn("text-xs", getTransactionTypeBadgeStyle(transaction.transaction_type))}>
    {getTypeLabel(transaction.transaction_type)}
  </Badge>
</TableCell>
```

With:

```tsx
<TableCell>
  <Badge variant="outline" className={cn("text-xs whitespace-nowrap", getTransactionTypeBadgeStyle(transaction.transaction_type))}>
    {getTypeLabel(transaction.transaction_type)}
  </Badge>
</TableCell>
```

- [ ] **Step 4: Verify the changes**

Run: `grep -n "max-w-\|truncate" components/transactions/transactions-table.tsx | head -5`

Expected: Shows 3+ lines with `max-w-` or `truncate` in TableCell classes

- [ ] **Step 5: Commit**

```bash
git add components/transactions/transactions-table.tsx
git commit -m "fix: transaction table badge and description overflow"
```

---

### Task 1.3: Fix Exchange Rates Panel - Equal Height Card Layout

**Files:**
- Modify: `components/dashboard/exchange-rates-panel.tsx`

**Context:** Exchange rate cards should have equal heights like KPI cards. Currently cards have variable heights based on content.

- [ ] **Step 1: Find the rate card rendering section**

Run: `grep -n "className.*gap\|className.*grid" components/dashboard/exchange-rates-panel.tsx | head -10`

Expected: Shows grid or flex container for rate cards

- [ ] **Step 2: Read the relevant section**

Run: `sed -n '100,200p' components/dashboard/exchange-rates-panel.tsx`

Note the exact structure of how cards are rendered.

- [ ] **Step 3: Apply equal-height pattern to rate card wrapper**

Find where rate cards are rendered in a grid (look for `rates.map(...)` and parent div). Replace the parent container className to include:

`auto-rows-fr` - to make all rows equal height
`h-full flex flex-col` - on each Card component

Example change:

```tsx
// Before:
<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">

// After:
<div className="grid gap-4 auto-rows-fr md:grid-cols-2 lg:grid-cols-4">
```

And on each Card component within:

```tsx
// Before:
<Card className="border border-border">

// After:
<Card className="border border-border h-full flex flex-col">
```

And on CardContent:

```tsx
// Before:
<CardContent className="...">

// After:
<CardContent className="... flex flex-col flex-1">
```

- [ ] **Step 4: Test responsive behavior**

Open dev tools and check:
- Desktop (1440px): All cards same height ✓
- Tablet (768px): Grid reflow works, cards align ✓
- Mobile (375px): Cards stack, no overflow ✓

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/exchange-rates-panel.tsx
git commit -m "fix: exchange rates panel equal height card layout"
```

---

## PHASE 2: Important Tables & Panels (Priority 2)

### Task 2.1: Fix Asset Table - Name & Platform Truncation

**Files:**
- Modify: `components/activos/assets-compact-row.tsx`

**Context:** Asset names and platform names can be long, causing table layout to break.

- [ ] **Step 1: Find the name and platform rendering**

Run: `grep -n "name\|platform" components/activos/assets-compact-row.tsx | head -10`

Expected: Shows TableCell elements rendering asset.name or similar

- [ ] **Step 2: Add truncation to name field**

Find the cell rendering `asset.name` and update:

```tsx
// Before:
<TableCell className="font-medium">{asset.name}</TableCell>

// After:
<TableCell className="font-medium truncate max-w-[200px]">{asset.name}</TableCell>
```

- [ ] **Step 3: Add truncation to platform field**

Find the cell rendering platform info and update:

```tsx
// Before:
<TableCell>{asset.platform}</TableCell>

// After:
<TableCell className="truncate max-w-[150px]">{asset.platform}</TableCell>
```

- [ ] **Step 4: Commit**

```bash
git add components/activos/assets-compact-row.tsx
git commit -m "fix: asset table name and platform text truncation"
```

---

### Task 2.2: Fix Subscription Table - Service Name & Period Truncation

**Files:**
- Modify: `components/suscripciones/subscriptions-compact-row.tsx`

**Context:** Service names and renewal dates can be long, breaking table layout.

- [ ] **Step 1: Find the service name rendering**

Run: `grep -n "service_name\|serviceName" components/suscripciones/subscriptions-compact-row.tsx`

Expected: Shows TableCell with service name

- [ ] **Step 2: Add truncation to service name**

Update service name cell:

```tsx
// Before:
<TableCell className="font-medium">{subscription.service_name}</TableCell>

// After:
<TableCell className="font-medium truncate max-w-[220px]">{subscription.service_name}</TableCell>
```

- [ ] **Step 3: Add truncation to renewal info if present**

Find renewal date/info cell and add:

```tsx
className="truncate max-w-[180px]"
```

- [ ] **Step 4: Commit**

```bash
git add components/suscripciones/subscriptions-compact-row.tsx
git commit -m "fix: subscription table service name text truncation"
```

---

### Task 2.3: Fix Balance Summary - Card Height & Icon Alignment

**Files:**
- Modify: `components/dashboard/balance-summary.tsx`

**Context:** Balance summary cards may have inconsistent heights. Need to apply equal-height pattern.

- [ ] **Step 1: Check if balance summary uses grid**

Run: `grep -n "grid\|Card" components/dashboard/balance-summary.tsx | head -15`

Expected: Shows Card components or grid layout

- [ ] **Step 2: Apply equal-height pattern to grid if present**

If there's a `<div className="grid ...">`:

```tsx
// Before:
<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">

// After:
<div className="grid gap-4 auto-rows-fr md:grid-cols-2 lg:grid-cols-3">
```

- [ ] **Step 3: Apply flex-col pattern to Card components**

```tsx
// Before:
<Card className="border border-border">

// After:
<Card className="border border-border h-full flex flex-col">
```

And CardContent:

```tsx
// Before:
<CardContent className="p-4">

// After:
<CardContent className="p-4 flex flex-col flex-1">
```

- [ ] **Step 4: Verify no icons overflow**

Ensure any icon containers have:
- `shrink-0 h-10 w-10` (or appropriate size)
- `flex items-center justify-center`

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/balance-summary.tsx
git commit -m "fix: balance summary card equal height layout"
```

---

### Task 2.4: Fix Assets Summary - Card & Icon Alignment

**Files:**
- Modify: `components/dashboard/assets-summary.tsx`

**Context:** Asset summary cards may have layout issues. Ensure proper icon containment.

- [ ] **Step 1: Review the assets summary layout**

Run: `head -100 components/dashboard/assets-summary.tsx`

Expected: Shows Card and icon components

- [ ] **Step 2: Apply card layout pattern if using cards**

```tsx
// Before:
<Card className="border border-border">

// After:
<Card className="border border-border h-full flex flex-col">
```

- [ ] **Step 3: Ensure icons are properly contained**

Find icon elements and verify:

```tsx
<div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md">
  {icon}
</div>
```

- [ ] **Step 4: Commit**

```bash
git add components/dashboard/assets-summary.tsx
git commit -m "fix: assets summary card layout and icon alignment"
```

---

### Task 2.5: Fix Recent Transactions - Card Heights & Badge Overflow

**Files:**
- Modify: `components/dashboard/recent-transactions.tsx`

**Context:** Recent transaction cards need equal heights and badge truncation.

- [ ] **Step 1: Check grid structure**

Run: `grep -n "grid\|Card" components/dashboard/recent-transactions.tsx | head -10`

Expected: Shows grid layout and Card components

- [ ] **Step 2: Apply equal-height pattern**

If grid present:

```tsx
// Before:
<div className="grid gap-4 md:grid-cols-2">

// After:
<div className="grid gap-4 auto-rows-fr md:grid-cols-2">
```

- [ ] **Step 3: Update Card classes**

```tsx
// Before:
<Card className="border border-border">

// After:
<Card className="border border-border h-full flex flex-col">
```

- [ ] **Step 4: Fix category badges**

```tsx
// Before:
<Badge className="...">{category.name}</Badge>

// After:
<Badge className="... truncate max-w-[120px]">{category.name}</Badge>
```

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/recent-transactions.tsx
git commit -m "fix: recent transactions card heights and badge truncation"
```

---

## PHASE 3: Forms & Modals (Priority 3)

### Task 3.1: Fix Transaction Form - Label Wrapping & Responsive

**Files:**
- Modify: `components/transactions/transaction-form.tsx`

**Context:** Form labels should wrap properly on mobile. Inputs should have max-width constraints.

- [ ] **Step 1: Find form field containers**

Run: `grep -n "className.*flex\|label" components/transactions/transaction-form.tsx | head -20`

Expected: Shows form field wrapper divs

- [ ] **Step 2: Add responsive label wrapping**

Find form field labels and ensure they have:

```tsx
<label className="text-sm font-medium mb-1 block">Field Label</label>
```

The `block` class ensures label wraps on its own line on mobile.

- [ ] **Step 3: Add max-width to input/textarea fields**

```tsx
// Before:
<input className="..." />
<textarea className="..." />

// After:
<input className="... max-w-full" />
<textarea className="... max-w-full" />
```

- [ ] **Step 4: Verify responsiveness**

Test at viewport sizes:
- 375px (mobile): Labels and inputs stack, no overflow ✓
- 768px (tablet): Inputs full width of container ✓

- [ ] **Step 5: Commit**

```bash
git add components/transactions/transaction-form.tsx
git commit -m "fix: transaction form label wrapping and responsive inputs"
```

---

### Task 3.2: Fix Transaction Details Modal - Content Overflow

**Files:**
- Modify: `components/transactions/transaction-details-modal.tsx`

**Context:** Long descriptions and category names in modal should not overflow.

- [ ] **Step 1: Find description rendering**

Run: `grep -n "description\|category" components/transactions/transaction-details-modal.tsx | head -15`

Expected: Shows modal content sections

- [ ] **Step 2: Add truncation to long text fields**

```tsx
// Before:
<p className="text-sm">{transaction.description}</p>

// After:
<p className="text-sm break-words">{transaction.description}</p>
```

- [ ] **Step 3: Add truncation to category badge if present**

```tsx
// Before:
<Badge>{category.name}</Badge>

// After:
<Badge className="truncate max-w-[150px]">{category.name}</Badge>
```

- [ ] **Step 4: Ensure modal has max-width constraint**

Find the modal content wrapper and verify it has:

```tsx
className="max-w-[90vw] md:max-w-[600px]"
```

- [ ] **Step 5: Commit**

```bash
git add components/transactions/transaction-details-modal.tsx
git commit -m "fix: transaction details modal content overflow"
```

---

### Task 3.3: Fix Asset & Subscription Forms

**Files:**
- Modify: `components/activos/asset-form.tsx`
- Modify: `components/suscripciones/subscription-form.tsx`

**Context:** Forms need consistent responsive label wrapping and input constraints.

- [ ] **Step 1: Update Asset Form**

In `components/activos/asset-form.tsx`, find all form field containers and add:
- `block` class to labels
- `max-w-full` to inputs
- Ensure proper spacing with `mb-1` on labels

- [ ] **Step 2: Update Subscription Form**

In `components/suscripciones/subscription-form.tsx`, apply same pattern:
- `block` on labels
- `max-w-full` on inputs
- `mb-1` spacing

- [ ] **Step 3: Test both forms at mobile**

View at 375px viewport, ensure:
- Labels don't overlap inputs ✓
- Inputs not wider than viewport ✓
- No text overflow ✓

- [ ] **Step 4: Commit**

```bash
git add components/activos/asset-form.tsx components/suscripciones/subscription-form.tsx
git commit -m "fix: asset and subscription form responsive layouts"
```

---

### Task 3.4: Fix Asset & Subscription Details Modals

**Files:**
- Modify: `components/activos/asset-details-modal.tsx`
- Modify: `components/suscripciones/subscription-details-modal.tsx`

**Context:** Long asset names, descriptions, and platform names should truncate in modals.

- [ ] **Step 1: Fix Asset Details Modal**

In `components/activos/asset-details-modal.tsx`:
- Add `truncate max-w-[200px]` to asset name
- Add `break-words` to description
- Ensure modal max-width: `max-w-[90vw] md:max-w-[600px]`

- [ ] **Step 2: Fix Subscription Details Modal**

In `components/suscripciones/subscription-details-modal.tsx`:
- Add `truncate max-w-[250px]` to service name
- Add `break-words` to notes/description fields
- Ensure modal max-width constraint

- [ ] **Step 3: Commit**

```bash
git add components/activos/asset-details-modal.tsx components/suscripciones/subscription-details-modal.tsx
git commit -m "fix: asset and subscription modals content overflow"
```

---

## PHASE 4: Admin & Polish (Priority 4)

### Task 4.1: Fix Users Management Table - Role & Email Truncation

**Files:**
- Modify: `components/admin/users-management.tsx`

**Context:** Email addresses and role badges can overflow in user table.

- [ ] **Step 1: Find email and role columns**

Run: `grep -n "email\|role" components/admin/users-management.tsx | head -15`

Expected: Shows table cells with email/role

- [ ] **Step 2: Add truncation to email column**

```tsx
// Before:
<TableCell>{user.email}</TableCell>

// After:
<TableCell className="truncate max-w-[200px] font-mono text-xs">{user.email}</TableCell>
```

- [ ] **Step 3: Add truncation to role badge if present**

```tsx
// Before:
<Badge>{user.role}</Badge>

// After:
<Badge className="whitespace-nowrap">{user.role}</Badge>
```

- [ ] **Step 4: Commit**

```bash
git add components/admin/users-management.tsx
git commit -m "fix: users management table email and role truncation"
```

---

### Task 4.2: Fix Pending Requests - Content Layout

**Files:**
- Modify: `components/admin/pending-requests.tsx`

**Context:** Request descriptions and user info should wrap properly.

- [ ] **Step 1: Find request description rendering**

Run: `grep -n "description\|reason" components/admin/pending-requests.tsx`

Expected: Shows request content sections

- [ ] **Step 2: Add text wrapping to descriptions**

```tsx
// Before:
<p className="text-sm">{request.description}</p>

// After:
<p className="text-sm break-words">{request.description}</p>
```

- [ ] **Step 3: Ensure container max-width**

Find request item wrapper and ensure:

```tsx
className="max-w-full break-words"
```

- [ ] **Step 4: Commit**

```bash
git add components/admin/pending-requests.tsx
git commit -m "fix: pending requests content layout and text wrapping"
```

---

### Task 4.3: Fix Pending Edits - Content Display

**Files:**
- Modify: `components/admin/pending-edits-section.tsx`

**Context:** Pending edit descriptions and field values should display properly.

- [ ] **Step 1: Find edit item content**

Run: `grep -n "className" components/admin/pending-edits-section.tsx | head -20`

Expected: Shows edit item rendering

- [ ] **Step 2: Add text wrapping to field values**

Find any fields displaying user input and add:

```tsx
className="break-words max-w-full"
```

- [ ] **Step 3: Ensure proper spacing**

Add `my-2` (vertical margin) between edit items for breathing room.

- [ ] **Step 4: Commit**

```bash
git add components/admin/pending-edits-section.tsx
git commit -m "fix: pending edits content display and wrapping"
```

---

### Task 4.4: Fix Veraz Alert - Text Wrapping

**Files:**
- Modify: `components/dashboard/veraz-alert.tsx`

**Context:** Alert messages should wrap on mobile.

- [ ] **Step 1: Find alert message text**

Run: `grep -n "text\|message" components/dashboard/veraz-alert.tsx | head -10`

Expected: Shows alert content

- [ ] **Step 2: Add text wrapping to alert message**

```tsx
// Before:
<p className="text-sm">{alertMessage}</p>

// After:
<p className="text-sm break-words">{alertMessage}</p>
```

- [ ] **Step 3: Ensure alert has max-width on mobile**

If alert is full-width, ensure it has:

```tsx
className="max-w-full"
```

- [ ] **Step 4: Commit**

```bash
git add components/dashboard/veraz-alert.tsx
git commit -m "fix: veraz alert text wrapping on mobile"
```

---

### Task 4.5: Fix Renewal Alert Banner - Text & Responsive Layout

**Files:**
- Modify: `components/suscripciones/renewal-alert-banner.tsx`

**Context:** Banner messages should wrap and fit on mobile.

- [ ] **Step 1: Find banner message**

Run: `grep -n "className.*text\|message" components/suscripciones/renewal-alert-banner.tsx`

Expected: Shows banner content

- [ ] **Step 2: Add responsive text wrapping**

```tsx
// Before:
<p className="font-medium">{bannerMessage}</p>

// After:
<p className="font-medium break-words">{bannerMessage}</p>
```

- [ ] **Step 3: Ensure banner layout is responsive**

Banner container should have:

```tsx
className="flex flex-col gap-2 md:flex-row md:items-center"
```

This allows stacking on mobile, side-by-side on desktop.

- [ ] **Step 4: Test responsive behavior**

At 375px viewport:
- Banner text wraps ✓
- No overflow ✓
- CTA button readable ✓

- [ ] **Step 5: Commit**

```bash
git add components/suscripciones/renewal-alert-banner.tsx
git commit -m "fix: renewal alert banner responsive text wrapping"
```

---

## Final Phase: Verification & Merge

### Task 5.1: Comprehensive Testing

- [ ] **Step 1: Test all pages on mobile (375px viewport)**

Navigate to each page and verify:
- No text overflow ✓
- Icons within bounds ✓
- Tables readable ✓
- Modals fit viewport ✓

Pages to test:
- Dashboard (/)
- Transactions (/transacciones)
- Assets (/activos)
- Subscriptions (/suscripciones)
- Balance Annual (/balance-anual)
- Exchange Rates (/cotizaciones)
- Admin sections (/admin/*)

- [ ] **Step 2: Test on tablet (768px viewport)**

Verify:
- Grid layouts reflow correctly ✓
- No strange spacing ✓
- Cards align properly ✓

- [ ] **Step 3: Test on desktop (1440px viewport)**

Verify:
- Full-width layouts work ✓
- Cards have equal heights ✓
- Tables display all columns ✓

- [ ] **Step 4: Test dark mode**

Toggle dark mode and verify:
- All text visible ✓
- No contrast issues ✓
- Badges readable ✓

---

### Task 5.2: Pre-Merge Verification

- [ ] **Step 1: Check git status**

Run: `git status`

Expected: No uncommitted changes

- [ ] **Step 2: Verify all commits are present**

Run: `git log --oneline feat/ui-polish-pass ^main | wc -l`

Expected: Should show commits for:
- Badge component
- Transaction table
- Exchange rates panel
- Asset table
- Subscription table
- Balance summary
- Assets summary
- Recent transactions
- Forms (asset, subscription, transaction)
- Modals (asset, subscription, transaction)
- Admin components
- Alerts

That's ~15+ commits total.

- [ ] **Step 3: Run build to ensure no TS errors**

Run: `pnpm build 2>&1 | tail -20`

Expected: Build completes with no TypeScript errors

- [ ] **Step 4: Run linter**

Run: `pnpm lint 2>&1 | tail -20`

Expected: No lint errors

---

### Task 5.3: Create Pull Request & Merge

- [ ] **Step 1: Push feature branch**

```bash
git push -u origin feat/ui-polish-pass
```

- [ ] **Step 2: Create pull request**

Run: `gh pr create --title "feat: UI polish pass - layout and overflow fixes" --body "$(cat <<'EOF'
## Summary

Comprehensive UI polish pass fixing layout, overflow, and alignment issues across 20+ components:

### Changes by Priority

**Priority 1 (Critical):**
- Badge component: Added truncation support
- Transaction table: Fixed category badge and description overflow
- Exchange rates panel: Applied equal-height card layout

**Priority 2 (Important):**
- Asset and subscription tables: Text truncation
- Balance, assets, recent transactions cards: Equal height layout

**Priority 3 (Medium):**
- Transaction, asset, subscription forms: Responsive layouts
- Detail modals: Content overflow fixes

**Priority 4 (Polish):**
- Admin tables: Truncation
- Alerts and banners: Text wrapping fixes

### Testing

All changes tested at:
- Mobile (375px)
- Tablet (768px)  
- Desktop (1440px)
- Dark mode

No overflow issues, proper text truncation, consistent card heights.

## Release Notes

This update improves the UI polish and visual consistency across the app by:
- Fixing badge overflow in tables and forms
- Ensuring cards have consistent heights
- Adding proper text wrapping on mobile
- Aligning icons and elements properly
EOF
)"`

- [ ] **Step 3: Wait for CI checks to pass**

Run: `gh pr checks --watch`

Expected: All CI checks pass

- [ ] **Step 4: Merge pull request**

```bash
gh pr merge --squash
```

This squashes all commits into one clean "feat: UI polish pass" commit.

- [ ] **Step 5: Verify merge on main**

```bash
git checkout main
git pull
git log --oneline -5
```

Expected: Last commit shows "feat: UI polish pass - layout and overflow fixes"

- [ ] **Step 6: Delete feature branch**

```bash
git branch -D feat/ui-polish-pass
git push origin --delete feat/ui-polish-pass
```

---

## Commit Summary

```
Total commits: ~15-20 (depending on grouping strategy)

Recommended grouping (5 commits):
1. "refactor: badge component support truncation" (Task 1.1)
2. "fix: priority 1 components (table, exchange rates)" (Tasks 1.2-1.3)
3. "fix: priority 2 tables and panels" (Tasks 2.1-2.5)
4. "fix: priority 3 forms and modals" (Tasks 3.1-3.4)
5. "fix: priority 4 admin components and alerts" (Tasks 4.1-4.5)

Then squash merge into main.
```

---

## Success Criteria

All of the following must be true:

- [ ] No text overflow in any component
- [ ] All badges truncate gracefully with ellipsis
- [ ] All cards in grids have equal heights
- [ ] Icons stay within h-10 w-10 containers
- [ ] Mobile responsive (375px-1440px tested)
- [ ] Dark mode working
- [ ] Build passes without errors
- [ ] Linter passes without errors
- [ ] PR merged to main

---

## Rollback Plan

If critical issues found post-merge:

```bash
git revert HEAD
git push origin main
```

This reverts all UI polish changes while preserving git history.

---

## Notes

- Use the same Tailwind classes throughout (e.g., `truncate max-w-[XXXpx]` pattern)
- Test frequently at mobile viewport (375px) - this is the most common breakage point
- Ensure `shrink-0` is used on all icon containers to prevent flex compression
- Use `flex-col flex-1` pattern on CardContent to enable bottom-pushed content
- Group related commits (e.g., all tables together) for easier review

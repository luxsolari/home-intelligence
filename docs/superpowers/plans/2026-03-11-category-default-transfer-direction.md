# Category Default Transfer Direction Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `default_transfer_direction` field to the `categories` table so admins can configure whether a transfer category defaults to "entrada" or "salida" when creating new transactions.

**Architecture:** Add a nullable `default_transfer_direction` column to `categories` (only relevant for balance-deducting transfers), expose it in the Category type, wire it through the server actions and the Settings UI (categories section), and consume it in the transaction form to replace the reverted regex heuristic.

**Tech Stack:** PostgreSQL (Supabase migration), TypeScript, Next.js Server Actions, React (client component), shadcn/ui Select

---

## Task 1: Database migration

**Files:**
- Create: `scripts/032-category-default-transfer-direction.sql`

- [ ] **Step 1: Write the migration**

```sql
-- scripts/032-category-default-transfer-direction.sql
ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS default_transfer_direction TEXT
    CHECK (default_transfer_direction IN ('entrada', 'salida'));

-- Seed sensible defaults for existing categories that impact balance
-- (admins can adjust via settings UI after migration)
UPDATE categories
SET default_transfer_direction = 'salida'
WHERE type = 'transfer'
  AND balance_deducting_default = true
  AND default_transfer_direction IS NULL;
```

- [ ] **Step 2: Run migration in Supabase SQL editor**

Apply the file contents in the Supabase dashboard SQL editor for the project.
Verify with: `SELECT id, name, default_transfer_direction FROM categories WHERE type = 'transfer';`
Expected: existing balance-deducting transfer categories now have `'salida'`, others have `NULL`.

- [ ] **Step 3: Commit**

```bash
git add scripts/032-category-default-transfer-direction.sql
git commit -m "chore: migration 032 - add default_transfer_direction to categories"
```

---

## Task 2: Update TypeScript type

**Files:**
- Modify: `lib/types.ts` (Category interface, line ~88–107)

- [ ] **Step 1: Add field to Category interface**

In `lib/types.ts`, inside `export interface Category { ... }`, add after `is_savings_transfer`:

```ts
default_transfer_direction: "entrada" | "salida" | null
```

- [ ] **Step 2: Verify no TS errors**

```bash
pnpm build 2>&1 | head -30
```

Expected: no new type errors.

- [ ] **Step 3: Commit**

```bash
git add lib/types.ts
git commit -m "feat: add default_transfer_direction to Category type"
```

---

## Task 3: Update server actions

**Files:**
- Modify: `lib/actions/categories.ts`

### 3a — `createCategory`

- [ ] **Step 1: Add parameter**

Add `defaultTransferDirection: "entrada" | "salida" | null = null` as a new parameter after `monthlyBudget`.

- [ ] **Step 2: Pass it to the insert**

Inside the `.insert({...})` call add:
```ts
default_transfer_direction: type === "transfer" && balanceDeductingDefault ? defaultTransferDirection : null,
```

### 3b — `updateCategory`

- [ ] **Step 3: Add parameter**

Add `defaultTransferDirection?: "entrada" | "salida" | null` after `monthlyBudget` in the function signature.

- [ ] **Step 4: Add to updateData type and assignment**

In the `updateData` type literal, add:
```ts
default_transfer_direction?: "entrada" | "salida" | null
```

In the conditional assignments block add:
```ts
if (defaultTransferDirection !== undefined) updateData.default_transfer_direction = defaultTransferDirection
```

- [ ] **Step 5: Verify no TS errors**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 6: Commit**

```bash
git add lib/actions/categories.ts
git commit -m "feat: wire default_transfer_direction through createCategory/updateCategory actions"
```

---

## Task 4: Settings UI — expose the new field

**Files:**
- Modify: `components/configuracion/settings-categories.tsx`

The component already has two separate editing surfaces for transfer categories:
- **Pencil (✏️) button** — edits name + savings/balance flags (inline edit mode, `editId` state)
- **Settings (⚙️) button** — edits defaults like `is_recurring`, payment method, etc. (Dialog, `defaultsEditId` state)

`default_transfer_direction` belongs with the Defaults dialog since it's a behavioral default.

- [ ] **Step 1: Add state variable**

After `const [editMonthlyBudget, setEditMonthlyBudget] = useState("")` add:
```tsx
const [editTransferDirection, setEditTransferDirection] = useState<"entrada" | "salida" | "">("")
```

- [ ] **Step 2: Populate state when opening the Defaults dialog**

In the Settings button `onClick` handler (around line 234–246), add:
```tsx
setEditTransferDirection(cat.default_transfer_direction || "")
```

- [ ] **Step 3: Add the Select inside the Defaults dialog**

Inside the Defaults dialog `<div className="space-y-4">`, add a new block **only for transfer categories that impact balance**:

```tsx
{categories.find((c) => c.id === defaultsEditId)?.type === "transfer" &&
  categories.find((c) => c.id === defaultsEditId)?.balance_deducting_default && (
  <div className="space-y-2">
    <Label htmlFor={`defaults-transfer-dir-${defaultsEditId}`}>
      Dirección por defecto
    </Label>
    <Select
      value={editTransferDirection || "none"}
      onValueChange={(val) => setEditTransferDirection(val === "none" ? "" : val as "entrada" | "salida")}
    >
      <SelectTrigger id={`defaults-transfer-dir-${defaultsEditId}`}>
        <SelectValue placeholder="Sin preferencia" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Sin preferencia (Salida)</SelectItem>
        <SelectItem value="salida">Salida (dinero saliente)</SelectItem>
        <SelectItem value="entrada">Entrada (dinero entrante)</SelectItem>
      </SelectContent>
    </Select>
  </div>
)}
```

- [ ] **Step 4: Pass new field when calling `handleUpdate` from the dialog**

The dialog's save button calls `handleUpdate(defaultsEditId)`. Update `handleUpdate` to also pass `editTransferDirection`:

In the `handleUpdate` function signature and body, pass the new arg to `updateCategory`:
```tsx
const result = await updateCategory(
  id,
  editName.trim(),
  categoryToUpdate?.type === "transfer" ? editTransferDeducting : undefined,
  categoryToUpdate?.type === "transfer" ? editSavingsTransfer : undefined,
  editIsRecurring,
  categoryToUpdate?.type !== "transfer" ? editPaymentMethod || null : undefined,
  categoryToUpdate?.type !== "transfer" ? editIsTaxDeductible : undefined,
  categoryToUpdate?.type === "income" ? editIncomeSource || null : undefined,
  editMonthlyBudget ? Number.parseFloat(editMonthlyBudget) : null,
  categoryToUpdate?.type === "transfer"
    ? (editTransferDirection as "entrada" | "salida" | null) || null
    : undefined,
)
```

- [ ] **Step 5: Display the current value as a badge on the category row**

In `renderGroup`, inside the transfer category badge block (the section that currently shows "Impacta balance" / "No impacta"), update the "Impacta balance" badge to also show direction:

```tsx
{cat.is_savings_transfer ? (
  <Badge ...>Transferencia a ahorros</Badge>
) : (
  <Badge ...>
    {cat.balance_deducting_default
      ? `Impacta balance · ${cat.default_transfer_direction === "entrada" ? "Entrada" : "Salida"}`
      : "No impacta"}
  </Badge>
)}
```

- [ ] **Step 6: Verify UI works end-to-end in dev**

```bash
pnpm dev
```

Open `/configuracion`, go to Transferencias, click ⚙️ on a balance-deducting category, confirm the "Dirección por defecto" select appears, change it, save, and verify the badge updates.

- [ ] **Step 7: Commit**

```bash
git add components/configuracion/settings-categories.tsx
git commit -m "feat: add default_transfer_direction selector to category defaults dialog"
```

---

## Task 5: Consume in transaction form

**Files:**
- Modify: `components/transactions/transaction-form.tsx`

The regex heuristic was already reverted. Now replace it with the DB-backed value.

- [ ] **Step 1: Apply direction default when a transfer category is selected**

In the `onValueChange` handler for the category Select (lines ~162–173), update the transfer branch:

```tsx
if (selectedType === "transfer") {
  setIsBalanceDeducting(!!selectedCat.balance_deducting_default)
  if (!isEditing && selectedCat.default_transfer_direction) {
    setTransferDirection(selectedCat.default_transfer_direction)
  }
}
```

- [ ] **Step 2: Verify no TS errors**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 3: Manual test**

- In dev, create a new transaction of type "Transferencia"
- Select "Transf. desde Ahorros" → direction should pre-select "Entrada"
- Select "Transf. a Ahorros" → direction should pre-select "Salida"
- Edit an existing transfer → direction should remain unchanged

- [ ] **Step 4: Commit**

```bash
git add components/transactions/transaction-form.tsx
git commit -m "feat: apply category default_transfer_direction when selecting transfer category in tx form"
```

---

## Task 6: Lint check

- [ ] **Step 1: Run linter**

```bash
pnpm lint
```

Expected: no new errors or warnings.

- [ ] **Step 2: If clean, create PR**

```bash
git push origin HEAD
gh pr create --title "feat: configurable default transfer direction per category" \
  --body "Adds default_transfer_direction to categories. Admins set it in Settings → Categorías → ⚙️ dialog. Consumed by transaction form when creating new transfer transactions."
```

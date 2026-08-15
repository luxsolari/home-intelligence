# PR #108 follow-up: projection settings save

## Review finding

`components/configuracion/settings-projections.tsx` saves the four global
projection settings with `Promise.all`, but ignores every returned result.
`upsertGlobalSetting` reports expected failures as `{ success: false, error }`
rather than throwing. Consequently, an authorization, RLS, or database failure
can leave part of the household configuration updated while the UI still says
"Guardado" (or "Predeterminados restaurados").

## Required fix

Make saving and resetting the projection configuration atomic from the user's
perspective.

- Prefer a dedicated server action that accepts all four settings and writes
  them together in one database operation/transaction.
- If separate writes remain necessary, inspect all results, report any failure
  to the user, and never show a success state after a partial failure.
- Apply the same behavior to both **Guardar cambios** and **Restaurar
  predeterminados**.
- Preserve the existing admin authorization check and global (household-wide)
  storage semantics.

## Acceptance criteria

1. A successful save updates all four keys:
   `projection_model`, `projection_sensitivity`,
   `projection_include_transfers`, and
   `projection_include_scheduled_expenses`.
2. If any persistence step fails, the UI shows an error rather than a success
   confirmation, and it does not claim the requested configuration was saved.
3. Add automated coverage for the failure path and the successful bulk update.
4. Re-run `pnpm test`, `pnpm lint`, and `pnpm build`.

## Review context

The rest of PR #108 passed review: 131 tests, lint/date validation, and the
production build all completed successfully during review.

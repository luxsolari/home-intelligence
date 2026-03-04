# Release Notes — Projections, Privacy & Settings UX

## Summary
This release improves projection transparency, privacy controls, and settings usability.

## What changed
- Projection math and labels were revised for clarity.
- Separate transfer-inclusion toggles were added for:
  - `Gasto estimado`
  - `Ahorro estimado`
- Default values are now explicit in the `Proyecciones` page.
- `Restaurar predeterminados` actions were added across configurable settings pages.
- A privacy mode toggle was expanded across sensitive app sections.

## Projection behavior (current)
- Projection models:
  - `Extrapolación mensual`
  - `Sin proyección`
  - `Mes anterior`
- Sensitivity applies only to `Extrapolación mensual`.
- Transfer inclusion can be configured independently per projected KPI.

## QA checklist
- [ ] Dashboard cards reflect selected model names.
- [ ] Transfer toggle in settings affects projected values as expected.
- [ ] `Incluye transferencias` badge in KPI cards matches setting state.
- [ ] Reset buttons restore defaults and show reset confirmation text.
- [ ] Privacy mode masks sensitive values in:
  - Dashboard
  - Transacciones
  - Balance mensual
  - Balance anual
  - Suscripciones
  - Activos

## PR assets checklist
- [ ] Screenshot: Proyecciones settings (with assumptions block visible)
- [ ] Screenshot: Dashboard KPI cards showing projection badges
- [ ] Screenshot: Privacy mode ON + header badge
- [ ] Screenshot: One settings page showing reset confirmation label

## Testing
- Lint: `pnpm lint`
- Unit tests: `pnpm test`

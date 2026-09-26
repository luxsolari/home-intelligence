# Database Migrations

All database migrations live in `supabase/migrations/`. This folder is the single source of truth — the legacy `scripts/` folder has been removed.

## Migration Format

Files follow the Supabase CLI naming convention:

```
YYYYMMDDHHMMSS_description.sql
```

The earliest migrations use `20230101` with sequential seconds; newer files use the date they were authored. Filename order is the application order.

## Running Migrations

### Local development (primary workflow)

```bash
# Apply only pending migrations without deleting local data
DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" supabase migration up

# If using Docker Desktop instead of Colima, omit the DOCKER_HOST prefix
supabase migration up
```

`supabase migration up` applies pending files in filename order. Use `supabase db reset` only for an intentional destructive clean replay.

> **Shared demo/blog project:** the public demo and the photography blog use the same Supabase project. Database, Auth, Storage, RLS, function, trigger, and API changes can affect both applications, so include both in the impact review when planning a fix or release. Read [`supabase/demo/README.md`](../supabase/demo/README.md) before making remote changes. Do not run this repository's `supabase db push` against the shared project or add Home Intelligence versions to its `schema_migrations`; apply reviewed SQL out of band and keep the shared ledger blog-only.

> **Investment history correction migration (`20260926031155`):** the new audit table is part of the demo's managed baseline. After reviewed SQL is applied out of band to the shared project, reinstall `supabase/demo/04-baseline-reset.sql` and capture a clean baseline before the interface reaches visitors. Otherwise the hourly restore rejects schema drift. No shared or household remote database is changed by preparing this migration.

### Production / remote project

```bash
# Link CLI to the remote project (one-time per machine)
supabase link --project-ref <project-ref>

# Push new migrations to the remote DB
DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" supabase db push
```

### Via Supabase Dashboard (manual fallback)

1. Open your project in [Supabase Dashboard](https://supabase.com/dashboard)
2. Navigate to SQL Editor
3. Paste and execute the migration file content

## Migration List

| File | Description |
|------|-------------|
| `20230101000001_create_schema.sql` | Initial schema: enums, categories, exchange_rates, transactions, subscriptions, assets, settings |
| `20230101000002_seed_categories.sql` | Default expense/income/transfer categories |
| `20230101000003_seed_exchange_rates.sql` | Initial exchange rate seed data |
| `20230101000004_seed_settings.sql` | Default application settings |
| `20230101000005_balance_deducting_transfers.sql` | Add balance-impacting transfer support |
| `20230101000006_add_savings_transfer_flag.sql` | Add `is_savings_transfer` flag to categories |
| `20230101000008_transaction_date_to_timestamp.sql` | Enable time tracking for transactions |
| `20230101000009_add_transfer_direction.sql` | Add transfer direction (entrada/salida) |
| `20230101000010_add_transaction_details.sql` | Add transaction metadata columns |
| `20230101000011_add_category_budgets.sql` | Monthly budget tracking per category |
| `20230101000012_add_updated_by.sql` | Add `updated_by` tracking to all tables |
| `20230101000013_create_profiles.sql` | User profiles table + auth trigger |
| `20230101000014_fix_updated_by_fk.sql` | Fix `updated_by` FK to reference `profiles` (must run after 013) |
| `20230101000015_add_created_by.sql` | Add `created_by` tracking |
| `20230101000016_enable_rls.sql` | Row Level Security policies for all tables |
| `20230101000017_fix_created_by_fk.sql` | Fix `created_by` FK constraints |
| `20230101000018_cleanup_future_dated_rates.sql` | Remove invalid future-dated exchange rates |
| `20230101000019_create_crypto_prices.sql` | Crypto price snapshot tables and indexes |
| `20230101000020_drop_crypto_daily_unique_index.sql` | Allow multiple crypto snapshots per day |
| `20230101000021_drop_exchange_rates_daily_unique.sql` | Allow multiple exchange-rate snapshots per day |
| `20230101000022_add_sync_run_id_to_price_tables.sql` | Sync grouping metadata for rates and crypto |
| `20230101000023_split_transaction_date_and_occurrence_timestamp.sql` | Restore date-only semantics for `transaction_date` |
| `20230101000024_enable_datetime_precision_for_subscriptions_assets.sql` | Precise datetime support for subscriptions/assets |
| `20230101000025_normalize_midnight_for_veraz_and_subscriptions.sql` | Normalize timestamps to local midnight |
| `20230101000026_seed_user_timezone.sql` | Seed default user timezone setting |
| `20230101000027_roles_viewer_pending_deletions.sql` | Viewer role + pending deletions table |
| `20230101000028_avatar_url_and_initial_role.sql` | Avatar URL on profiles + initial role assignment |
| `20230101000029_subscription_categories_and_flexible_period.sql` | Subscription categories table + flexible period support |
| `20230101000030_add_is_shared_to_subscriptions.sql` | Shared subscription flag |
| `20230101000031_subscription_status_and_periods.sql` | Subscription status enum + period tracking |
| `20230101000032_pending_edits_and_permissions.sql` | Pending edits queue + member permissions table |
| `20230101000033_category_default_transfer_direction.sql` | Default transfer direction per category |
| `20230101000034_fix_member_permissions_null_unique.sql` | Fix null-unique constraint on member permissions |
| `20230101000035_member_permissions_scope.sql` | Permission scopes (own / members / admin) |
| `20230101000036_member_notified_at.sql` | `member_notified_at` column on pending tables |
| `20230101000037_add_is_onboarding_complete_function.sql` | `is_onboarding_complete()` DB function |
| `20230101000038_deleted_user_placeholder.sql` | Placeholder para conservar registros de usuarios eliminados |
| `20230101000039_fix_is_onboarding_complete.sql` | Corrección de onboarding |
| `20230101000040_create_user_settings.sql` | Configuración por usuario |
| `20230101000041_grant_table_permissions.sql` | Grants base para PostgREST |
| `20260613000000_add_is_projected_to_transactions.sql` | Transacciones proyectadas |
| `20260614000000_category_member_delete_permissions.sql` | Permisos de eliminación de categorías |
| `20260614000001_set_category_ownership.sql` | Auditoría de propiedad de categorías |
| `20260617000000_create_accounts_table.sql` | Tabla de cuentas y cuentas semilla |
| `20260617000001_add_account_columns.sql` | Relaciones de cuentas y backfill |
| `20260617000002_seed_account_type_on_categories.sql` | Vínculo de tarjeta de crédito con tipo de cuenta |
| `20260617000003_grant_accounts_permissions.sql` | Grants de la tabla `accounts` |
| `20260617000004_complete_accounts_semantics.sql` | Perímetro de balance, edición de cuentas, RLS y fechas semilla |
| `20260617000005_add_internal_account_transfer_category.sql` | Categoría dedicada para transferencias entre cuentas propias |
| `20260617000006_account_opening_balance_reconciliation.sql` | Conciliación automática del saldo inicial en el libro mayor |
| `20260617000007_harden_multi_account_invariants.sql` | Invariantes de transferencias, registros internos, categorías de tarjeta y RLS |
| `20260617000008_enforce_account_transaction_semantics.sql` | Validación DB de cuentas/transacciones y propiedad en INSERT |
| `20260617000009_fix_encoding_remediation.sql` | Remediación de encoding y funciones de invariantes |
| `20260617000010_per_user_legacy_accounts_backfill.sql` | Reemplaza el backfill global a la cuenta MercadoPago compartida por una cuenta de legado por usuario |
| `20260617000011_add_legacy_account_type.sql` | Agrega el tipo `legacy` al CHECK de `accounts.type` y reclasifica las cuentas creadas en la 000010 |
| `20260617000012_rename_legacy_accounts.sql` | Renombra las cuentas de legado a un nombre más limpio |
| `20260617000013_asset_deployment_transactions.sql` | Columnas, categorías y backfill inicial de despliegues |
| `20260618000000_remove_activos_generales_seed.sql` | Elimina la cartera de inversión pre-sembrada |
| `20260618000001_savings_transfer_to_internal.sql` | Convierte transferencias de ahorro en internas |
| `20260619000000_builtin_savings_transfer_categories.sql` | Categorías built-in de transferencias hacia/desde carteras |
| `20260619000001_remove_seeded_categories.sql` | Elimina únicamente las filas exactas del seed histórico |
| `20260619000002_assets_quantity_ticker.sql` | Cantidad y ticker para valuación automática de cripto |
| `20260619000003_fix_deployment_transaction_semantics.sql` | Corrige despliegues existentes a tipo gasto |
| `20260619000004_atomic_asset_deployments.sql` | Sincronización atómica y timezone-aware de despliegues |
| `20260619000005_savings_and_investment_transfers.sql` | Tipo savings, categorías separadas y restricciones de origen/destino |
| `20260619000006_fixup_deleted_seed_categories.sql` | Corrección de categorías semilla eliminadas |
| `20260619000007_recategorize_by_description.sql` | Recategorización por descripción |
| `20260619000008_drop_unused_seeded_categories.sql` | Elimina categorías semilla sin uso |
| `20260619000009_remap_transf_internas_legado.sql` | Remapea transferencias internas legacy |
| `20260619000010_wipe_all_user_data.sql` | Limpieza controlada de datos de usuario para reset local |
| `20260619000011_fresh_category_defaults.sql` | Defaults frescos de categorías |
| `20260624000000_rename_savings_categories_to_reservas.sql` | Renombra categorías de ahorro a reservas |
| `20260627000001_seed_crypto_prices.sql` | Seed de precios cripto |
| `20260628000000_portfolio_dual_currency.sql` | Doble moneda en carteras legacy |
| `20260628000001_investment_cash_pool_transaction_trigger.sql` | Trigger legacy para pool de efectivo de inversión |
| `20260628000002_reverse_investment_cash_pool_before_delete.sql` | Reversa de pool legacy antes de eliminar transacciones |
| `20260628000003_remove_activos_module.sql` | Elimina el módulo de inversiones anterior para reconstrucción |
| `20260629000000_readd_investment_account_type.sql` | Reagrega el tipo `investment`, actualiza semántica de transferencias y resembra categorías de inversión |
| `20260629000001_create_assets_table.sql` | Nueva tabla `assets` para posiciones de inversión con RLS endurecido |
| `20260629000002_create_investment_movements.sql` | Ledger `investment_movements` para efectivo, compras, ventas, swaps, movimientos y valuaciones |
| `20260629000003_asset_permissions_plumbing.sql` | Agrega `asset` a constraints de permisos y solicitudes de edición |
| `20260629000004_investment_rpcs.sql` | RPC transaccional `apply_asset_change` y helpers de autorización para cambios de activos |
| `20260629000005_investment_phase2_rpcs.sql` | RPCs transaccionales para swaps y movimientos entre carteras |
| `20260629000006_veraz_per_user.sql` | Veraz pasa a ser por usuario: limpia los seeds globales heredados en `settings` para que no se filtren a quien no guardó los suyos |
| `20260629000007_large_amount_global_setting.sql` | Mueve el umbral de "monto grande" de por-usuario a global, sembrando defaults sin pisar los del admin |
| `20260701000001_create_market_prices.sql` | Tabla `market_prices` con precios en vivo de acciones, CEDEARs, bonos y FCI (extiende a los demás tipos el patrón que ya usaba `crypto_prices`) |
| `20260701000002_create_investment_valuation_snapshots.sql` | Snapshots diarios de valuación por cartera para graficar valor en el tiempo; una fila por `(account_id, recorded_at)`, sin backfill retroactivo |
| `20260701000003_investment_expense_income_movements.sql` | Movimientos `expense`/`income` directamente sobre un activo (ej. tarjeta virtual Nexo/Binance), etiquetados con `category_id` |
| `20260701000004_asset_move_network_fee.sql` | `apply_asset_move()` acepta `quantity_from`/`quantity_to` independientes para reflejar la comisión de red en movimientos cripto entre carteras |
| `20260701000005_expense_pseudotransfer_destination.sql` | Pseudotransferencias: un gasto con categoría `is_internal_transfer` puede llevar `destination_account_id` (ej. pagar una tarjeta de crédito) |
| `20260701000006_expense_pseudotransfer_destination_check.sql` | Corrige el CHECK a nivel tabla que la 20260701000005 dejó sin relajar y que seguía exigiendo `transaction_type = 'transfer'` |
| `20260731000001_create_dual_investments.sql` | Tabla `dual_investments`: contratos duales estilo Binance (Sell High / Buy Low) sobre posiciones cripto, con liquidación manual |
| `20260731000002_dual_investment_rpcs.sql` | RPCs atómicas de apertura, liquidación y cancelación de duales, con re-derivación server-side |
| `20260807000001_projection_settings_global.sql` | Config de proyecciones pasa a scope global de admin y unifica las claves por tarjeta (ahorro/gasto) en una sola |
| `20260907000001_fix_auth_user_null_tokens.sql` | Coerce a `''` las columnas de token en `auth.users` que la migración 038 dejó en `NULL` (rompía los endpoints admin de GoTrue) |
| `20260920162714_create_invites.sql` | Registro por invitación de un solo uso |
| `20260920162856_gate_avatar_uploads.sql` | Restringe la carga de avatares |
| `20260920164123_mark_existing_households_setup.sql` | Marca como configurados los hogares existentes |
| `20260922000001_soft_delete_profiles.sql` | Conserva atribución al dar de baja integrantes |
| `20260922000002_own_record_writes_under_rls.sql` | Aplica permisos de registros propios mediante RLS |
| `20260924000001_investment_delete_permissions.sql` | Borrado autorizado de posiciones, contratos y carteras |
| `20260925001508_revoke_anon_investment_rpc_execution.sql` | Niega a anónimos las mutaciones de inversiones |
| `20260926031155_investment_history_corrections.sql` | Corrección atómica y auditoría del historial de carteras |

## Adding a New Migration

1. Create a new file in `supabase/migrations/` with the current timestamp:
   ```bash
   # Get a valid timestamp
   date +%Y%m%d%H%M%S
   ```
2. Name it `<timestamp>_description.sql`
3. Write the migration (use `IF NOT EXISTS` / `IF EXISTS` guards for idempotency where practical)
4. Also create the corresponding numbered file in the legacy reference list if you need a human-readable script (optional)
5. Run `supabase migration up` locally to apply pending files without deleting data; use a separate disposable stack for a clean replay when needed
6. Commit both the migration file and any related app changes together

## Known Ordering Notes

- `20230101000013_create_profiles.sql` **must** run before `20230101000014_fix_updated_by_fk.sql` — the FK references `public.profiles`. The original scripts had this reversed (worked on production because the auth trigger had already created the table).

## Date Handling in Migrations

- `transactions.transaction_date` — **DATE-only** field (no timezone)
- `transactions.transaction_occurred_at` — TIMESTAMPTZ (preserved legacy timestamp)
- `subscriptions.renewal_at`, `subscriptions.trial_end_at` — TIMESTAMPTZ
- `assets.last_updated` — TIMESTAMPTZ

See [14-date-handling-contract.md](./14-date-handling-contract.md) for app-layer handling rules.

---

**Last Updated**: September 2026
**Current Migration Version**: `20260926031155`

> La fuente de verdad es `supabase/migrations/`; esta tabla es una guía de lectura.

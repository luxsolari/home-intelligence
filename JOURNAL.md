# Journal

## 2026-09-26 — Integrar la corrección del resumen con el historial de carteras

- PR #168 llegó a `develop` como `24a266e`. Se fusionó esa base en la rama de PR #167 y se conservaron las entradas 0.36.1 y 0.37.0 de ambos changelogs, con la versión final 0.37.0. La revisión detectó que el RPC admitía `NaN` o infinito enviados como cadenas directamente a PostgreSQL; ahora rechaza esos valores antes de escribir.
- Verificado tras la integración: generación de tipos, TypeScript, ESLint, contrato de fechas, 255 pruebas Vitest, compilación de producción con webpack y `git diff --check`. Una prueba SQL local con `ROLLBACK` rechazó `NaN` y mantuvo el error habitual para un número finito y una fila inexistente. La migración se aplicó al hogar: tabla con RLS, lectura anónima denegada, RPC anónimo denegado y autenticado habilitado. La herramienta de Supabase había registrado la hora de aplicación como versión; el ledger del hogar se alineó con el archivo `20260926031155` y se volvió a comprobar. Los asesores de seguridad sólo sumaron el RPC autenticado previsto. En el demo/blog se aplicó el mismo SQL fuera de banda; el ledger sigue con sus 15 migraciones exclusivas del blog, 14 tablas coinciden con la nueva captura, el trabajo por hora conserva su programación y las nuevas funciones niegan la ejecución anónima.
- Abierto: fusionar PR #167 en `develop`, promover 0.37.0 a `main` y comprobar ambos despliegues. La revisión automática rechazó la operación combinada que también redefinía y reprogramaba el trabajo de restablecimiento; Lux autorizó expresamente la variante acotada que sólo actualizó la lista de tablas administradas y capturó una base limpia bajo bloqueo y comprobación de deriva.
- Descartado: aceptar únicamente la validación Zod del formulario, porque el RPC autenticado también se puede invocar directamente.
- Archivos principales: `supabase/migrations/20260926031155_investment_history_corrections.sql`, `CHANGELOG.md`, `lib/changelog.ts`, `JOURNAL.md`, `proxy.ts`.

## 2026-09-26 — Preparar la edición y eliminación del historial de carteras para 0.37.0

- El historial de `/activos/[id]` ahora ofrece acciones sobre movimientos de inversión y transferencias comunes. Las transferencias comunes reutilizan su formulario de transacciones; las internas tienen una corrección acotada de monto, moneda, fecha y notas. Para movimientos de inversión, `correct_investment_movement` aplica el cambio de la fila elegida, las operaciones posteriores vinculadas, las posiciones actuales y los contratos correspondientes en una transacción, con versión optimista y auditoría. `investment_movement_dependency_ids` recorre swaps, pares entre carteras y contratos duales; la solicitud debe incluir y confirmar cada operación dependiente. Las solicitudes de integrantes usan `pending_edits` y el mismo RPC al aprobarse.
- La eliminación de una liquidación o bloqueo dual con ciclos posteriores sigue un orden explícito desde las filas más recientes. Se descartó el borrado automático en cascada porque la revisión de aprobación lo rechazó como riesgo de borrar historial financiero no seleccionado por el usuario.
- Verificado en la base local con pruebas SQL que terminan en `ROLLBACK`: compra con venta posterior y costo corregido, rechazo de propuestas incompletas o desactualizadas, cierre transitivo por swap/movimiento entre carteras/dual, edición de bloqueo dual liquidado con liquidación vinculada, edición y eliminación de movimientos simples, aprobación administrativa y denegación de ejecución anónima. La tabla y los RPC tienen RLS/grants verificados; los asesores de seguridad no informan hallazgos nuevos, y la política de lectura se ajustó para evitar el aviso de rendimiento nuevo. TypeScript, ESLint, contrato de fechas, 248 pruebas Vitest, build de producción con webpack y `git diff --check` pasaron. `/about` generado contiene 0.37.0 y su nota pública. En navegador local se abrió el diálogo en escritorio y 375 px (`scrollWidth = 375`), y una edición cambió la compra de USD -500 a -600, el costo retirado de la venta posterior de 100 a 120 y el costo actual de la posición de 400 a 480; el P&L realizado pasó de +50 a +30 y quedó una fila de auditoría. La cuenta, posición, movimientos, snapshot, auditoría y usuario temporal de prueba se retiraron: conteos finales 0 en las seis categorías.
- PR #167 se abrió como borrador separado hacia `develop`; sus comprobaciones de vista previa de Vercel pasaron y GitHub verificó la firma del commit. Abierto: revisión del PR y aplicación de la migración revisada al hogar y, fuera de banda, al demo/blog antes de promover 0.37.0 a `main`. No se aplicó SQL remoto en esta tarea.
- Descartado: eliminar sólo una fila del ledger, porque desajusta tenencias y contratos; levantar sin revisión el bloqueo de operaciones posteriores, porque podría dejar costos realizados incoherentes. Se eligió una corrección vinculada y confirmada. El borrado de contratos duales posteriores debe seguir siendo explícito. La revisión automática rechazó crear un administrador local temporal hasta que Lux autorizó precisamente esa prueba; tras la autorización se creó, usó y eliminó.
- Archivos principales: `supabase/migrations/20260926031155_investment_history_corrections.sql`, `supabase/demo/04-baseline-reset.sql`, `lib/actions/investment-history.ts`, `components/activos/history-correction-dialog.tsx`, `components/activos/cartera-detail-client.tsx`, `components/admin/pending-edits-section.tsx`, `lib/changelog.ts`, `CHANGELOG.md`, `docs/02-architecture.md`, `docs/03-database-schema.md`, `docs/05-database-migrations.md`, `JOURNAL.md`.

## 2026-09-26 — Publicar la versión 0.36.0 en main

- PR #166 fusionó `develop` en `main` como `0692e43` para publicar 0.36.0. El árbol de archivos era idéntico al de la rama de PR #165, ya verificado con TypeScript, lint, contrato de fechas, 247 pruebas, compilación e inspección local de escritorio y teléfono.
- Antes de fusionar se comprobó que el diff no agregaba migraciones y que `package.json`, `APP_VERSION`, `/about` y `CHANGELOG.md` coincidían en 0.36.0 con fecha 2026-09-26. La base del hogar registra las migraciones hasta `20260925001508`. En el proyecto compartido demo/blog, que conserva el ledger propio del blog, se verificaron directamente las tablas, RLS, funciones de inversión y permisos de ejecución. Las seis funciones de entrada niegan `anon` y permiten `authenticated`; las cinco auxiliares no admiten llamadas externas. La base del demo coincidía con su captura en las 13 tablas administradas.
- Los dos proyectos de Vercel llegaron a `READY` con el commit `0692e43` y no mostraron errores de ejecución desde la fusión. `/about` del demo respondió 200 y mostró 0.36.0; la ruta del hogar devolvió el control de seguridad 429, por lo que esa respuesta HTML no pudo comprobarse. GitHub informó la firma del merge como válida.
- Abierto: no se verificó la vista autenticada del hogar tras el despliegue. No se aplicó SQL remoto: 0.36.0 no requería migraciones nuevas. El trabajo de edición del historial de carteras sigue en una rama separada para 0.37.0.
- Archivos principales: `JOURNAL.md`, `package.json`, `lib/changelog.ts`, `CHANGELOG.md`; PR #166 y migraciones hasta `20260925001508`.

## 2026-09-26 — Evitar cifras falsas en el resumen tras renovar la sesión

- La captura mostraba la cotización usada como `$1` y los totales USD sumaban el importe ARS sin conversión. En la base del hogar había cotizaciones USD Cripto y Oficial válidas. En el minuto de un `GET /` que devolvió 200, los registros de Supabase mostraron 38 solicitudes de renovación de token (3 con 429) y Vercel registró errores `AuthApiError` por límite de peticiones. El origen exacto de cada consulta fallida no quedó registrado porque `getInvestmentRates` ignoraba su error; la relación entre la ráfaga de renovaciones y ese fallo es una inferencia respaldada por los registros y el código.
- El proxy ahora renueva las cookies una vez antes de entregar la petición al render; los layouts siguen decidiendo el acceso. Las lecturas de preferencias usan `getCurrentUser`, memorizado por petición, en lugar de repetir `auth.getUser`. La consulta de cotizaciones ya no sustituye un error o una tasa ausente por `$1`; los snapshots del sistema usan el cliente administrativo para leer esas cotizaciones. Si falla una lectura financiera crítica, el resumen muestra un estado temporal con reintento en vez de cifras parciales. Se preparó 0.36.1 en ambas versiones y ambos changelogs.
- Verificado: pruebas focalizadas de cookies, preferencias y cotizaciones; 254 pruebas Vitest, ESLint, contrato de fechas, TypeScript y build de producción con webpack pasaron. En el build servido localmente, `/auth/login` y `/about` respondieron 200, y `/` sin sesión redirigió a `/auth/login` con 307. `/about` generado contiene 0.36.1. `git diff --check` pasó.
- Abierto: no se reprodujo en navegador una sesión autenticada vencida antes de desplegar; la verificación de ese caso en producción requiere observar una renovación posterior sin la ráfaga de solicitudes. No hubo migraciones ni cambios en las bases remotas.
- Descartado: una cotización `$1` almacenada como causa; las filas vigentes tenían valores normales. Se conservó la autorización en los layouts en vez de convertir el proxy en un guardia de rutas.
- Archivos principales: `proxy.ts`, `lib/actions/settings.ts`, `lib/actions/investments.ts`, `lib/investment-rate-utils.ts`, `app/(dashboard)/page.tsx`, `components/dashboard/dashboard-retry-button.tsx`, `lib/changelog.ts`, `CHANGELOG.md`, `AGENTS.md`, `docs/02-architecture.md`, `JOURNAL.md`.

## 2026-09-26 — Preparar la versión 0.36.0 en PR #165

- PR #165 tenía la nota técnica en `CHANGELOG.md` pero omitía la versión y el changelog visible en `/about`. Se preparó 0.36.0 en `package.json`, `APP_VERSION`, la primera entrada pública y la sección fechada del changelog técnico, con un nuevo `[Unreleased]` vacío.
- Por instrucción de Lux, `AGENTS.md` y `docs/11-release-notes.md` ahora exigen los dos changelogs y las versiones alineadas antes de cada PR, también hacia `develop`. La preferencia se guardó además en una nota de memoria persistente fuera del repositorio.
- Verificado: acuerdo de las tres ubicaciones de versión, generación de tipos de Next y TypeScript, ESLint, contrato de fechas, 247 pruebas Vitest, compilación de producción y presencia de 0.36.0 y sus notas en el HTML generado de `/about`. `git diff --check` pasó. El build usó acceso de red para obtener las fuentes configuradas.
- Abierto: la promoción de 0.36.0 a `main` es un paso posterior; si se publica otro día, corregir la fecha de ambos changelogs antes de ese release.
- Descartado: no hubo cambio de esquema, dependencias ni comportamiento financiero en esta corrección de versión y documentación.
- Archivos principales: `package.json`, `lib/changelog.ts`, `CHANGELOG.md`, `AGENTS.md`, `docs/11-release-notes.md`, `JOURNAL.md`.

## 2026-09-25 — Mostrar saldos junto a las cuentas elegidas en formularios

- Se agregaron ayudas de saldo actual a transacciones y proyecciones, compras de activos financiadas con efectivo y gastos/ingresos de cartera. El editor de cuentas muestra el saldo previo al cambio; los diálogos de inversión existentes conservan sus ayudas y ahora las ocultan con el modo privacidad. En el detalle de cartera, cambiar de cartera ya dispone del efectivo de todas las carteras visibles.
- La revisión encontró que editar una cartera cargaba el efectivo actual en los campos de efectivo inicial. El detalle ahora obtiene el movimiento `opening` para esos campos y muestra el efectivo actual por separado. El formulario de transacciones apila tipo y categoría en teléfono; antes el selector de categoría provocaba desplazamiento horizontal.
- Verificado: generación de tipos de Next, TypeScript, ESLint, contrato de fechas, 247 pruebas Vitest, compilación de producción y `git diff --check`. Una vista local temporal con cifras inventadas mostró las ayudas a ancho de escritorio y a 375 px; cambiar cartera y moneda actualizó la cifra, y el diálogo de transacciones dejó de desbordar. La vista temporal se retiró. `pnpm` intentó reinstalar dependencias sin red; se ejecutaron las herramientas locales directamente. La compilación necesitó acceso a Google Fonts y pasó al habilitarlo.
- Abierto: el usuario inspeccionó las pantallas con una sesión local y confirmó el aspecto de los cambios; el agente no comprobó valores de saldo autenticados ni ejercitó el guardado del efectivo inicial. El acceso del agente con la cuenta demo documentada terminó en error de autenticación. No se ejecutaron mutaciones financieras ni migraciones.
- Descartado: suscripciones y primer arranque no eligen una cuenta existente; el filtro de transacciones es de consulta, y las operaciones sobre unidades de activos ya muestran la cantidad disponible o total en sus controles.
- Archivos principales: `components/transactions/transaction-form.tsx`, `components/activos/asset-form.tsx`, `components/activos/cartera-card-dialog.tsx`, `components/activos/cartera-form.tsx`, `components/activos/cartera-detail-client.tsx`, `components/cuentas/account-form.tsx`, `lib/actions/investments.ts`, `lib/types.ts`, `docs/02-architecture.md`, `CHANGELOG.md`.

## 2026-09-24 — Flag the shared demo/blog Supabase project

- Added the shared-project warning to `AGENTS.md` and the remote-migration section of `docs/05-database-migrations.md`: the demo and photography blog share one Supabase project, so fixes and releases must account for both applications. The note also preserves the rule against pushing Home Intelligence migrations into the blog's migration ledger.
- Added the corresponding developer-facing note under `[Unreleased]` in `CHANGELOG.md` before opening the PR.
- Verified the details and existing out-of-band SQL guidance against `supabase/demo/README.md`; `git diff --check` passed. Documentation-only change; no application tests were run.
- Still open: none.
- Files that matter: `AGENTS.md`, `CHANGELOG.md`, `docs/05-database-migrations.md`, `supabase/demo/README.md`.

## 2026-09-24 — Promote 0.35.1 and backport the release

- PR #159 merged to `main` as `5241c6f`; PR #160 backported the release merge to `develop` as `13118d58`.
- Both production Vercel deployments reached `READY`, with both checks green. The demo `/about` route returned 200 and showed v0.35.1. The household route fetch hit Vercel's 429 security checkpoint, so that route was not verified over HTTP.
- Both Supabase migrations were applied to the household and shared demo/blog projects through the integration. The household ledger records the Home Intelligence migration versions; the shared project keeps its blog-only ledger. Privilege queries confirm anonymous investment writes are denied and authenticated entrypoints remain granted.
- Still open: authenticated investment RPC writes and the member deletion flow were not exercised end to end. Supabase advisors continue to report unrelated existing public functions and mutable search paths outside this change.
- Files that matter: `CHANGELOG.md`, `JOURNAL.md`, `lib/changelog.ts`, `supabase/migrations/20260924000001_investment_delete_permissions.sql`, `supabase/migrations/20260925001508_revoke_anon_investment_rpc_execution.sql`.

## 2026-09-24 — Deny anonymous investment RPC execution

- The Supabase security review found that `anon` retained direct execution grants on investment `SECURITY DEFINER` RPCs. A local rollback-only probe confirmed an anonymous asset insert through `_upsert_target_asset`, bypassing the guarded entrypoint.
- Migration `20260925001508_revoke_anon_investment_rpc_execution.sql` removes external access to internal helpers, denies `anon` on the investment mutation entrypoints, and retains `authenticated` and `service_role` access to those app entrypoints.
- Verified locally: the migration applied; `has_function_privilege` confirms `anon` cannot execute any investment mutation RPC or internal helper, while `authenticated` retains entrypoint access. The pre-migration probe confirmed the anonymous write. An authenticated write through the guarded RPC was not verified: the combined SQL probe returned `unexpected EOF` and the debug attempt timed out.
- Applied through the Supabase integration to the household and shared demo/blog projects. The household ledger records the exact migration version; the shared project keeps its separate blog migration history. Read-only privilege queries on both confirm no investment mutation RPC is executable by `anon`, all intended app entrypoints remain executable by `authenticated`, and internal helpers are private. Advisors still report unrelated existing functions with anonymous execution or mutable search paths; the investment RPCs are absent from the anonymous-execution findings.
- Still open: push this migration and changelog update to the release PR, then merge after its checks pass. The browser-driven Server Action flow and authenticated database write were not exercised end to end.
- Files that matter: `supabase/migrations/20260925001508_revoke_anon_investment_rpc_execution.sql`, `docs/02-architecture.md`, `CHANGELOG.md`.

## 2026-09-24 — Activos deletion honors own-record overrides

- The settings image shows Romina has `allow` for her own records across the resource types. The cause was in the investment deletion routes: members were sent to `requestDeletion` unconditionally, while that helper did not resolve the own-record override.
- Added authenticated deletion RPCs for positions, closed dual-investment contracts, and investment accounts. Each checks the JWT actor and the matching `can_modify_own('asset'|'account')` permission. Cartera cleanup now runs in one transaction and leaves its protected opening-balance row to the account trigger.
- The application now resolves `allow` / `request` / `block` before choosing direct deletion, approval, or denial. Admin approval uses the same investment RPCs; the dialogs distinguish direct deletion from an approval request.
- Added migration `20260924000001_investment_delete_permissions.sql` and updated the architecture, permission, and release notes. The release candidate moves the user-facing note into the dated 0.35.1 entry; the published 0.35.0 history remains unchanged.
- Verified locally: `supabase migration up --local` applied the pending own-record RLS migration and this migration without resetting the database. Rollback-only SQL scenarios passed for own asset allow, asset/account request denial, own cartera cleanup, own closed-dual allow, dual request denial, the linked-asset guard, and cartera deletion with a nonzero opening balance. Follow-up counts showed no synthetic rows remained; all three RPCs exist. All 247 Vitest tests, full ESLint, the date-contract check, TypeScript, the production build, and `git diff --check` passed. The build needed network access for the app's Google Fonts. The `pnpm typecheck` wrapper stopped before TypeScript because it tried to replace `node_modules` without a TTY; local `next typegen` and `tsc --noEmit` passed directly.
- PR #157 merged into `develop` as `617eebd`; the post-merge Vercel check passed and GitHub reports the merge commit signature as verified. Migration `20260924000001` was then applied through the Supabase integration to the household project with its exact ledger version, and out of band to the shared demo/blog project without touching the blog migration ledger. A read-only privilege check confirmed all three RPCs deny `anon`, grant `authenticated`, and fix `search_path` to `public`.
- Still open: the browser-driven Next Server Action flow was not exercised.
- Files that matter: `lib/actions/investments.ts`, `lib/actions/pending-deletions.ts`, `supabase/migrations/20260924000001_investment_delete_permissions.sql`, `components/activos/`, `app/(dashboard)/activos/`, `app/about/page.tsx`, and `lib/changelog.ts`.

## 2026-09-24 — Promote 0.35.0 and backport main history

- PR #154 merged the button-feedback work into `develop` as `c8dd93a`; release PR #155 merged `develop` into `main` as `73c2c4d`. The release diff contained no migration or schema change, and the tested feature-branch tree matched `develop` exactly.
- Both Vercel production projects, `home-intelligence` and `home-intelligence-demo`, reached READY on `73c2c4d`. Each live `/about` and `/auth/login` returned HTTP 200, displayed v0.35.0, and produced no browser page errors. The preview check, local type check, lint, 247 tests, and production build had passed before promotion.
- This branch fast-forwarded from `develop` to the `main` merge commit so the release history can be brought back to `develop` by PR. No application files changed in the backport; this entry records the release evidence.
- Still open: authenticated long-running actions were not exercised on production. If the release needs rollback, use the prior READY Vercel deployments; there is no database migration to reverse. Files that matter: `JOURNAL.md`, `package.json`, `lib/changelog.ts`, and `CHANGELOG.md`.

## 2026-09-24 — Prepare 0.35.0 for button feedback

- Lux asked whether the broad new button behavior should bump the version. Chose 0.35.0 as a minor user-visible feature rather than 0.34.1 as a narrow patch. `package.json`, `APP_VERSION`, the first public `CHANGELOG` entry, and the closed developer changelog section now agree; a fresh empty `[Unreleased]` remains above.
- Moved the public button note from the temporary "En preparación" section into the dated 0.35.0 entry and removed that now-empty mechanism. The release is prepared on the PR branch against `develop`; `main` has not been changed. If publication happens after 2026-09-24, the release date must be corrected before promotion to `main`.
- Verified: version consistency check, TypeScript, ESLint, date contract, all 247 Vitest tests, and production build passed. Production `/about` at 1280 px and 375 px showed v0.35.0, "Señal de Vida", and the button entry, with no duplicate upcoming section, overflow, or browser page errors. No migration is in the PR.
- Files that matter: `package.json`, `lib/changelog.ts`, `CHANGELOG.md`, `app/about/page.tsx`, and `docs/11-release-notes.md`.

## 2026-09-24 — User-facing pending-button note stays unreleased

- Added the button feedback change to `UNRELEASED_CHANGES` in `lib/changelog.ts` and displayed it in a separate "En preparación" section on `/about`. `APP_VERSION` and the dated release history remain at 0.34.0; the stats now say "Cambios publicados" so they do not imply the upcoming item was released.
- Updated the release notes procedure to move upcoming user-facing entries into a dated `CHANGELOG` version and clear the pending list when publishing.
- Verified: `next typegen` + TypeScript, focused ESLint, all 247 Vitest tests, and the production build passed. The production `/about` page showed the new entry and v0.34.0 as current at 1280 px and 375 px; no horizontal overflow or browser page errors. No database or auth path changed.
- Open: move the entry into the next release and empty `UNRELEASED_CHANGES` then. Files that matter: `lib/changelog.ts`, `app/about/page.tsx`, and `docs/11-release-notes.md`.

## 2026-09-24 — Pending spinners rotate in both motion modes

- PR preflight: `next typegen` + `tsc --noEmit`, ESLint, the date-contract check, all 247 Vitest tests, and the production build passed on 2026-09-24. The PR contains no database migration; authenticated long-running actions remain outside browser verification.
- Diagnosed the still-spinner report against computed browser styles. With normal motion, the page-level spinner used `button-working-spin` and the shared icon used Tailwind `spin`; with reduced motion, the page CSS set `animation: none` and `motion-safe:animate-spin` did not apply. This reproduced the static spinner without assuming the user's system setting.
- Removed those two reduced-motion stops and set both paths to a 650 ms rotation, making movement visible within the 450 ms minimum click state. The accessible pending label and button dimensions are unchanged.
- Verified in browser contexts set explicitly to normal and reduced motion: both spinner paths reported a 0.65 s animation and their computed transforms changed over 160 ms; no page errors appeared. TypeScript, ESLint, and diff checks are recorded with this task below. Open: no authenticated action was exercised in the browser.
- Files that matter: `components/ui/pending-indicator.tsx`, `app/globals.css`, `docs/04-development-guide.md`, and `CHANGELOG.md`.

## 2026-09-24 — Reconciled the original button inventory

- The original 225 `rg` matches were 203 JSX opening controls and 22 imports or closing tags: 150 shared `Button`, 40 native `<button>`, and 13 `AlertDialogAction`.
- The current JSX still has 203 corresponding controls: 147 direct shared buttons, 8 `Button asChild` links, 35 native buttons, and 13 confirmation actions. Five native buttons moved to the shared component. Static checks found no unmatched `asChild` target or missing feedback provider/indicator path.
- Verified an `asChild` link on the local auth-error page: the 16 px spinner appeared without changing button width, the second click was blocked, state reset after 450 ms, and the browser reported no page errors. This is a coverage audit, not an authenticated click-through of every conditional control; immediate navigation can remove a control before its brief animation is visible.
- No application code changed in this audit. Files that matter: `components/ui/button.tsx`, `components/ui/button-feedback.tsx`, `components/ui/alert-dialog.tsx`, `components/ui/pending-indicator.tsx`, and `app/layout.tsx`.

## 2026-09-24 — Spinner-only feedback fits narrow controls

- Replaced the visible "Procesando…" text with a centered spinner in shared buttons, confirmation actions, dropdown actions, and the page-level button feedback. The original children stay in layout while hidden, so button width does not change during the pending state. "Procesando…" remains available as an accessible label.
- The page-level spinner now inherits the button's live text color while its visible text is hidden. A browser check caught poor contrast when theme and submit were activated together; this keeps the spinner legible after that theme change. Removed redundant changing labels in the avatar and sign-out controls.
- Verified: TypeScript, ESLint, the date-contract check, `git diff --check`, and all 247 Vitest tests passed. On the local login page at 1280 px and 375 px widths, the spinner was 16 px within a 28 px theme button, submit width stayed unchanged, there was no mobile horizontal overflow, and the browser reported no page errors. The form's required-field validation still ran. Authenticated action dialogs were not exercised in the browser.
- Ruled out visible dots: the existing spinner provides one consistent indicator at a fixed size. Files that matter: `components/ui/pending-indicator.tsx`, `components/ui/button.tsx`, `components/ui/button-feedback.tsx`, `components/ui/alert-dialog.tsx`, `components/ui/dropdown-menu.tsx`, `app/globals.css`, `components/perfil/avatar-crop-dialog.tsx`, `components/layout/sidebar-user.tsx`, `docs/04-development-guide.md`, and `CHANGELOG.md`.

## 2026-09-24 — Pending feedback for long-running button actions

- Shared `Button` now shows a minimum 450 ms click state, locks promise-returning clicks until settlement, observes server-action form submissions, and accepts an explicit `pending` flag for client-managed form state. The visible state uses the Spanish label "Procesando…" with a pulsing spinner; icon buttons retain a screen-reader label.
- Wired existing pending flags across save, search, export, account, asset, subscription, settings, and admin actions. Confirmation actions keep their dialog open until the click promise settles. Sign out, data-scope controls, and filter navigation also expose pending feedback. The category defaults editor now returns its save promise to the button rather than closing immediately.
- The first pass narrowed "all buttons" to async actions. Corrected that scope: `ButtonFeedback` adds a short pulse and repeat-click guard for native buttons and library-rendered button controls, while `Button` handles its own short pulse. Dropdown menu items now retain their menu and pending state while an async click runs. Existing server-side authorization and mutation paths were not changed.
- Verified: `next typegen` plus `tsc --noEmit`, ESLint, date-contract validation, `git diff --check`, and 247 Vitest tests after the broader click change. On the live local login page, a native button blocked a second click, showed the pulsing "Procesando…" label, and reset after 450 ms; the login submit button showed the same feedback while browser validation still rejected empty required fields. No page errors appeared. The production build stopped while fetching Google Fonts because network access was unavailable. Authenticated pages and long server actions were not exercised in the browser.
- Files that matter: `components/ui/button.tsx`, `components/ui/button-feedback.tsx`, `components/ui/alert-dialog.tsx`, `components/ui/dropdown-menu.tsx`, `app/layout.tsx`, `app/globals.css`, affected action controls under `components/`, `docs/04-development-guide.md`, and `CHANGELOG.md`.

## 2026-09-23 — The debt board says what is closed, and what each open item costs to close

Lux asked for the document to state explicitly what is resolved and to specify the solution for
each open item. Pushed directly to `develop` and `main` at his instruction, bypassing the PR
convention — his call on his repo, and a docs-only change.

- **Added a status board at the top.** Seven entries, ~700 lines, and no index existed: the state
  of the board could only be read by scanning every heading. Each row now carries the status and
  the named fix.
- Defined what the statuses mean, because they were being used loosely: *RESOLVED* is behaviour
  fixed **and** verified with the evidence in the entry, not code merged. *OPEN* means a decision
  is recorded and the work is deliberately undone — so "open" never reads as "undiagnosed".
- **TD-006's heading was stale and contradicted its own body.** It said "one live and unmitigated"
  while the body already recorded the blog write vector closed in three layers on 2026-09-22.
  Corrected to "sharing unchanged, both exposures bounded", with a dated note saying what moved.
  Found by checking the heading against the body rather than trusting either — a heading is what a
  scan reads, so a stale one is worse than a stale paragraph.
- **TD-007 closed on a vague paragraph; it now names four fixes.** The useful part was not listing
  them but stating how they relate:
  - Reactivation is the real work, and `getAllProfiles` filtering `deleted_at is null` is the
    blocker to discover *before* starting, not during.
  - The burned address is **subsumed** by reactivation, not a separate fix — worth saying, because
    it looks like two problems.
  - The retained `auth.users.email` is **held pending a decision**, because scrubbing it conflicts
    with reactivation: release the address and you cannot return the account to the right person.
    Two coherent designs, one unmade choice; nothing should change there until it is made.
  - The avatar file has **no conflict and no decision** attached, so it is the cheapest of the
    four, and it is flagged to ride along with reactivation: a public bucket plus a code path that
    cannot delete means the first deactivation of someone with a photo makes it permanent.
- **Verified:** documentation only, no application code touched, so no tests were run — checked by
  reading the diff and by confirming all seven headings still parse. `main` was an ancestor of
  `develop`, so both branches take the same commit as a fast-forward with no merge commit and no
  divergence.
- Files that matter: docs/TECHNICAL_DEBT.md, CHANGELOG.md.

## 2026-09-23 — Release 0.34.0, "Quién y Cuándo"

Lux asked to cut the release and merge develop into main.

- **Pre-flight first, because main is what the household's production deployment and the public demo
  both track.** The release procedure's step 4 is the dangerous one — code reaching production ahead
  of a migration makes queries fail silently. Checked both projects directly rather than trusting
  the entries that say it was done: `can_modify_own(text)` present, both soft-delete columns, 5
  policies referencing the function, and on production both migration history rows. On the demo
  also: `member_permissions` seeded (5 rows), the credential trigger attached, the reset job
  scheduled. Nothing pending, so the deploy carries no schema risk.
- **0.33.0 → 0.34.0.** Minor, because `[Unreleased]` held several `feat` and no breaking change. Not
  1.0.0 — that is reserved for the household/public split, per AGENTS.md, and nothing here goes near
  it.
- Three places bumped as the convention requires: `package.json`, `APP_VERSION` plus a new entry at
  the top of `lib/changelog.ts`, and `## [Unreleased]` closed as `## [0.34.0] - 2026-09-23` with a
  fresh empty `[Unreleased]` above.
- **The section had two separate `### Changed` blocks**, from insertions across different sittings.
  Merged into one while closing it, per Keep a Changelog. Done mechanically — parse by heading,
  concatenate, re-emit in canonical order — and the bullet count was asserted before and after: 50
  either way (Added 20, Changed 11, Fixed 14, Removed 5). Nothing dropped.
- **The public entry is seven changes out of fifty bullets**, which is the point of the two-file
  split: `lib/changelog.ts` is what a household member reads. Kept the two that actually affected
  their data — dates resolved in the server's zone rather than the household's, and days-to-due off
  by one across a DST transition — plus the timezone setting, the deactivation change and its new
  warning, the service-role removal, and the demo being usable. Left out every TD entry, AGENTS.md
  correction, lint change and doc rewrite.
- Titled "Quién y Cuándo": the release's two real themes are whose records these are after someone
  leaves, and what date something happened on. Matches the register of "Una Sola Cara", "Puertas
  Afuera".
- **Verified:** `pnpm typecheck` clean and echoing `0.34.0` (the free check that the package.json
  bump took), `pnpm lint` clean including the date contract, `pnpm test` 247 passed across 22 files,
  and `pnpm build` succeeded — the release procedure's step 5.
- Files that matter: package.json, lib/changelog.ts, CHANGELOG.md.

## 2026-09-23 — Deactivation now warns about what it cannot undo

Lux asked for a warning rather than a fix, explicitly as a stopgap until reactivation is designed.

- **What was already there:** the dialog ended with "No se puede deshacer." — true, but a trailing
  clause after four lines of explanation, and easy to skim past.
- **What was missing entirely:** any mention that the member's email address is burned. That is the
  consequence an admin cannot discover on their own until a re-invite fails weeks later with a
  message that tells them to try again.
- Added a set-apart warning block inside the dialog: cannot be undone, cannot be reactivated,
  address occupied for good, and what actually happens if the person returns — invited under a
  different address, new member, earlier records still under the anonymous identifier.
- The success toast now repeats the address consequence, since the dialog's version is gone from the
  screen by then.
- **A nesting trap worth recording:** Radix renders `AlertDialogDescription` as a `<p>`, so the
  warning is a `block`-display `<span>` rather than a `<div>`. A div there is invalid HTML and would
  have produced a hydration warning. Noted in a comment at the call site.
- Used `border-expense` / `text-expense` after checking the token is real — `--color-expense` is
  registered in `app/globals.css` and `text-expense` was already in use in this same file. Not
  assumed from the button's `bg-expense`.
- **Deliberately not built:** a check at invite-mint time that would catch a burned address when the
  admin types it, which is the genuinely useful version. It needs an `auth.users` lookup from the
  invite flow and is beyond what was asked; noted here rather than started.
- TD-007 updated to say the consequence is now disclosed, and to say plainly that disclosure is not
  a fix — the behaviour it describes is unchanged.
- **Verified:** `pnpm typecheck` clean, `pnpm lint` clean including the date contract, `pnpm test`
  247 passed across 22 files. Not verified: how the block renders at narrow widths — no browser
  reachable from here, and the app's own responsive rule means that is worth a glance on a phone.
- Files that matter: components/admin/users-management.tsx, docs/TECHNICAL_DEBT.md, CHANGELOG.md.

## 2026-09-23 — The avatars bucket is public, so TD-007's open question is answered

I had left "is the avatars bucket publicly readable" to Lux as a two-second dashboard check. That
was the wrong call — I have read access to both projects and could answer it myself, which is what
the honesty rule about not delegating verification is for. Checked instead of asked.

- **`storage.buckets.public` is `true` on both projects.** So a departed member's avatar needs no
  session and no JWT: a plain GET on the object path serves it. The `storage.objects` RLS policies
  are not what gates reads of a public bucket, which is the part that makes this worse than the
  entry implied.
- **Nothing is exposed today.** Production holds 2 avatar objects and 0 deactivated profiles. The
  exposure begins the first time a member who uploaded an avatar is deactivated, and is permanent
  from then on, since no code path removes the object.
- **The fix, when it is wanted:** a Storage API call inside `deactivateUser`. Not optional-nice —
  it is the *only* route, because `storage.protect_delete()` refuses a direct SQL DELETE on
  `storage.objects` and `pg_cron` cannot reach the Storage API. Same constraint already documented
  for the demo reset.
- **Not fixed here.** Nothing is orphaned yet and the change belongs with the reactivation work
  Lux deferred, not bolted onto a documentation commit.
- **Verified:** queried both projects directly for bucket flags, object counts and deactivated
  profile counts. Documentation-only change; no application code touched, so no tests run.
- Files that matter: docs/TECHNICAL_DEBT.md (TD-007 item 3).

## 2026-09-23 — TD-001 closed, and its own rationale was backwards

Lux ran check 1 on his local stack and reported results; check 2 was discharged here.

- **Check 1 passed**, all three assertions. Deactivated `bruno@ejemplo.com` as the admin: rejected
  at login, records shown as `Miembro 20eb` rather than collapsed into "Usuario Eliminado", and
  patrimonio neto identical at 96 057,13 USD before and after. That last one is the real proof —
  the old hard delete moved `created_by`, so a departed member's records changed hands.
- **Check 2 was discharged without a second trip to his machine.** `handle_new_user` is a database
  trigger and needs no application: `createUser` is an `auth.users` insert carrying the invite's
  role in `user_metadata`, which is exactly what was reproduced on the demo project inside a
  transaction that was rolled back. Rollback was **confirmed honoured first** with a throwaway
  table before anything was written, and the project was confirmed clean afterwards — no synthetic
  users, no synthetic profiles, no leftover `deleted_at`, 3 active real profiles.
- Scenario A (one member deactivated, admin active): new account role `viewer`. Passes.
- **Scenario B (every real profile deactivated): `admin`.** Which confirms the inversion I had
  only inferred from the SQL the day before. TD-001 claimed the added `deleted_at is null` clause
  stops deactivation from making the next signup an admin; it does the opposite, because
  `is_first_user` is `NOT EXISTS(real, active profile)` and excluding deactivated rows shrinks that
  set. Corrected in the entry rather than edited away, with the measurement.
- **What actually prevents the escalation** is `deactivateUser` refusing self-deactivation, so the
  acting admin always survives. The guard is in the server action, not the SQL. Worth knowing
  before anyone "simplifies" that check.
- **Lux's first attempt at check 2 failed for a reason that turned out to be a product fact**, not
  a mis-run: he minted the invite for the address of the member he had just deactivated, and signup
  refused with "already been registered". Correct behaviour — the `auth.users` row is retained
  deliberately — but it means a departed member's address is burned for good. My runbook never said
  the address had to be one that never existed; that omission was mine.
- **New TD-007** for what exercising the flow surfaced, all sharing one root (the retained row keeps
  its email): no reactivation path anywhere, the burned address, and a PII scrub narrower than
  TD-001 claims — `auth.users.email` retained indefinitely, and the avatar *file* never removed
  from storage, only its URL cleared. Left explicitly unverified in the entry: whether the avatars
  bucket is publicly readable, which decides whether that file is reachable without a session.
- **Reactivation designed, then deferred at Lux's call.** Recorded as two designs that are not the
  same product — reactivate (returns as themselves, records theirs again) versus free the address
  (returns as a new profile, old records stay `Miembro xxxx`). Reactivation is the right one;
  freeing the address is deliberately not offered as an admin preference, since that makes "does
  attribution survive" a setting nobody remembers choosing. The blocker if it is ever picked up:
  `getAllProfiles` filters deactivated members out, so the admin page cannot list one.
- **Ruled out:** correcting the `handle_new_user` clause itself. The behaviour is safe as it stands,
  the reachable-state argument holds, and changing promotion logic to fix a comment is a worse
  trade than fixing the comment.
- **A false alarm, recorded so nobody re-investigates it.** The "Incl. usuarios eliminados" toggle
  looked missing; it renders on `role === "admin" && scope === "mine"` and the check was done in
  "all" scope. It also governs the legacy placeholder rows, not soft-deleted members.
- **Also noted, not fixed:** `?error=registro` is a catch-all that renders "Probá de nuevo" for an
  already-registered address, which can never succeed. In TD-007 as minor.
- **Verified:** no application code changed, so no tests were run — this is a documentation change
  and was checked by reading the diff. The database work was the two rolled-back transactions
  above, both confirmed to have left nothing behind.
- **Still open:** the segments/"pro" product direction is Lux's to write up with Codex and was
  deliberately kept out of TD-007. The audit log remains separate and undiscussed, as TD-001 said.
- Files that matter: docs/TECHNICAL_DEBT.md (TD-001 closed, TD-007 added), CHANGELOG.md.

## 2026-09-23 — A visitor could brick the demo by changing Bruno's password

Lux asked what happens if a visitor changes a visitor account's password. The answer was worse than
either of us assumed, so he chose prevention over the alternative (restoring the hash hourly).

- **The hole.** `changePassword` (`lib/actions/profiles.ts:248`) only requires the current password,
  and the demo prints its own credentials on the login page. `/perfil` has no role gate, so Bruno
  *and* Clara could do it. Four clicks and the published credentials stop working for everyone.
- **Nothing would have undone it.** `demo.managed_tables()` is twelve `public` tables plus `profiles`
  updated in place; `auth.users` appears nowhere in `04-baseline-reset.sql`. The README states that
  exclusion as a feature — passwords and Ana's ban survive every reset — and it is, but it is also
  exactly what made a visitor's change permanent. Both halves are now written down together.
- **Bounded to a lockout, not a takeover, which is why this was not a fire.** Grepped for an
  email-change surface: `updateUser({ email })` appears nowhere in the app. `role` lives in
  `profiles`, which the reset *does* restore (line 189), and `updateOwnProfile` writes only
  `full_name` and `avatar_color`.
- **Avatar uploads were already blocked** — checked rather than assumed: `is_demo_account()` exists
  on the live project and all three `avatars_*_own` policies carry `AND NOT is_demo_account()`. Half
  of what Lux asked for was done a day earlier.
- **The control is a `BEFORE UPDATE` trigger on `auth.users`, not the server action.** A visitor with
  a session has a JWT, and GoTrue's `PUT /auth/v1/user` changes a password without this application
  seeing the call. Every path ends at an UPDATE on `auth.users`, so that is where it belongs. The
  server action refuses too, but for the error message; said so in the code so nobody mistakes it for
  the control.
- **Feasibility checked before designing on it**: `postgres` is *not* a member of
  `supabase_auth_admin` (which owns `auth.users`) but does hold `TRIGGER` on it, and
  `on_auth_user_created` is precedent for a postgres-owned trigger function there.
- **The escape hatch is required, not a convenience.** Because `postgres` lacks ownership,
  `ALTER TABLE ... DISABLE TRIGGER` is unavailable — without a way through, those passwords could
  never be reset by anyone again. `SET LOCAL demo.allow_credential_change = 'on'` opens it for one
  transaction. Unreachable from outside: setting a GUC needs a SQL connection, PostgREST exposes only
  `request.*` from the JWT, and GoTrue sets nothing.
- **Scope was the risk, not the logic.** This `auth.users` is shared with the photography blog, so
  Lux's own account is in the table and a trigger that raised on ordinary writes would lock him out
  of both apps. It raises only on `IS DISTINCT FROM` changes to `encrypted_password` or `email`, for
  addresses in the new `demo_account_emails()`.
- **Verified in two stages rather than straight onto `auth.users`.** First six cases against a
  scratch table carrying the same trigger function — password change blocked, email change blocked,
  bookkeeping-only update allowed, same-value password rewrite allowed, non-demo account allowed,
  hatch allowed. Then five against live `auth.users`, using no-op writes (`SET x = x`) and, for the
  hatch, a fresh bcrypt hash of the *same* password so the trigger saw a real change while the
  credential stayed `demo-1234`. All eleven passed; both published credentials still verify against
  `demo-1234` afterwards, and the scratch tables were dropped.
- **Applied to the live demo project** (`fbyklapnjxhbtmwjsdnj`), including the refactored
  `is_demo_account()`, so the database matches the file. Confirmed after: helper returns the three
  addresses, three avatar policies intact, trigger attached.
- **Ruled out:** restoring `encrypted_password` from the baseline hourly. It would have bounded the
  damage to an hour instead of preventing it, and it is the weaker control — prevention costs a
  visitor nothing, since changing a shared demo password was never a sensible thing to offer.
- **Also ruled out:** blocking `phone` and `banned_until` in the same trigger. No surface reaches
  them and a wider trigger on a shared `auth.users` is a worse trade than a narrow one.
- **Verified**: `pnpm typecheck` clean, `pnpm lint` clean (including the date contract), `pnpm test`
  247 passed across 22 files.
- **Still open**: the trigger is applied by hand, like the rest of `supabase/demo/`, so a project
  rebuilt from scratch needs `01-restrict-demo-account.sql` re-applied — the README says so and now
  says why. Nothing verifies from the outside that it is installed.
- Files that matter: supabase/demo/01-restrict-demo-account.sql, supabase/demo/README.md,
  lib/actions/profiles.ts, components/perfil/change-password-card.tsx, lib/demo.ts, CHANGELOG.md.

## 2026-09-22 — The demo login advertised credentials that did not exist

- **Lux merged `develop` into `main` himself (#143) and the deploy is healthy**, but the demo login
  failed with "credenciales incorrectas" against the exact pair printed on its own splash screen.
- **Cause: a code-versus-data gap I created and did not close.** `lib/demo.ts` is what the login page
  reads, so publishing Bruno and Clara there takes effect the instant the code deploys. The passwords
  live in the database, and `scripts/seed-demo.mjs` only governs a **fresh** seed — the demo project
  was seeded under the old script, where `demo@ejemplo.com` got `demo-1234` and the three personas got
  the unguessable household password. I changed both halves in the same PR and shipped only one of
  them, because the other half is data.
- **Fixed on the demo project**, not in code: `encrypted_password = crypt('demo-1234', gen_salt('bf', 10))`
  for Bruno and Clara. GoTrue stores bcrypt (`$2a$10$`, 60 chars) and pgcrypto is installed, so this is
  the format it already uses rather than a substitution.
- **Verified rather than assumed**, with the check GoTrue itself performs — re-hash the candidate using
  the stored hash as the salt: `encrypted_password = crypt('demo-1234', encrypted_password)` returns
  true for Bruno and Clara, **false for Ana**, who also remains banned. Ana staying closed was the
  thing most worth confirming, since a blanket update would have reopened the admin account.
- **`auth.users` is outside the managed baseline**, so the new passwords and Ana's ban survive every
  hourly reset rather than being restored away. Confirmed afterwards: 0 drift across 13 tables.
- **The general lesson, written into `supabase/demo/README.md`:** a change split between code and
  seeded data only half-ships. The new "Migrating a demo that was already seeded" section carries the
  whole in-place path — passwords, the admin ban, the `member_permissions` rows, retiring the old
  viewer — and says to recapture the baseline **last**, since `capture_baseline()` snapshots
  `profiles` and capturing before an account is removed is what leaves `baseline_drift()` dirty.
- **Checked the branch state after his merge rather than assuming:** `origin/develop..origin/main` is
  just the #143 merge commit, so `develop` holds all the content and AGENTS.md's backport rule does not
  apply — nothing reached `main` without coming through `develop`.
- Open, unchanged: TD-001's deactivation flow is still unexercised, and nothing in the demo has been
  clicked through by hand — which is precisely how this got out, so that item is worth more than it
  looked yesterday.
- Files that matter: supabase/demo/README.md, CHANGELOG.md. The fix itself was data on the demo
  project, with no code change needed.

## Earlier entries, one line each

Entries 16–49 (2026-09-20 to 2026-09-22) are folded below, followed by the 68 earlier summaries from 2026-09-14 to 2026-09-20. Decisions and recorded failures remain; routine detail is not. Full text stays in git history: `git log -p -- JOURNAL.md`.

### 2026-09-22 — Route B, demo permissions and blog admin
- Expanded Route B to enforce own-record `member_permissions` in RLS after correcting the original scope and a false claim that permission rows were empty; JWT impersonation caught regressions, and the blog admin gained an owner check.

### 2026-09-22 — Baseline restore replaces the broken demo reset
- Replaced a cron reset that failed 28 of 29 runs with fingerprinted baseline restore; fixed profile drift, retained FK protections, rejected avatar deletion, and guarded reapplying the old reset.

### 2026-09-22 — TD-001 merged; migration CLI had the wrong project
- Applied the profile migration to production and demo by separate paths; refused `migration repair` that would damage the blog ledger, recorded the shared-auth blog admin exposure, and corrected the two-layer fix plan after Lux's pushback.

### 2026-09-22 — TD-001 migration verified locally, not remotely
- Lux clarified the migration evidence was local only; documented that previews use production, corrected the release checklist to require migration before deploy, and left member deactivation itself untested.

### 2026-09-22 — TD-001 implemented; original deletion plan was impossible
- Replaced profile hard-delete with ban, anonymization and preserved attribution; rejected `ON DELETE SET NULL` on the profile PK and a category-conflicting `is_system` change, and kept the audit log out of scope.

### 2026-09-21 — Household timezone became editable
- Added an admin selector reading the global timezone; changing it does not red-date existing records, and no running-app check was available at the time.

### 2026-09-21 — TD-004 corrected its own premise
- Validated timezone values at generic settings write/read boundaries after finding the setup picker already existed; validation uses `Intl`, not the curated UI list, and catches arbitrary Server Action input.

### 2026-09-21 — Server year, month and today now use household time
- Added 1-indexed `getDatePartsInTZ`, fixed DST-sensitive `daysUntilDateOnly` and invalid stored zones; kept the year/month rule as manual review to avoid lint false positives.

### 2026-09-21 — Date-only records stopped following server UTC
- Replaced eight call sites and read-window arithmetic with household-timezone helpers; added a focused lint guard after correcting false-positive patterns and a mistaken DST expectation, and left unverifiable historical dates unchanged.

### 2026-09-21 — A stale autosync document exposed a live date bug
- Removed the misplaced document only after tracing its still-live helper to a demonstrated Vercel UTC date shift; deferred the financial-data change to TD-002 with a plan and regression guard.

### 2026-09-21 — Architecture map cut to orientation
- Removed the stale 61-line tree transcription, verified the remaining paths, and restored `cn()` after finding that the shortened instructions had lost its only mention.

### 2026-09-21 — Agent-map lint removed after audit
- Removed the 13-filename check because the repo had no CI or hooks and it had never caught real drift; kept the date-contract guard because it catches silent financial-date errors.

### 2026-09-21 — Fresh-clone typecheck repaired
- Changed `pnpm typecheck` to run `next typegen` before TypeScript after reproducing missing `next-env.d.ts` errors on a cold tree; rejected a duplicate image-module declaration.

### 2026-09-21 — AGENTS.md became the single instruction entry point
- Deleted the duplicate `CLAUDE.md` and parity check after documenting the Claude fallback; preserved the real tree-map check until its later audit showed it was ineffective.

### 2026-09-21 — 0.33.0 released as “Una Sola Cara”
- Bumped the version for the unified favicon and sidebar mark; chose a minor user-visible release despite the `fix:` commit and kept the cache-busting version change.

### 2026-09-21 — Logo and docs reachability pass
- Simplified the favicon for 16px legibility, removed 30 stale design-plan files, and corrected the analyzer's impossible “unreachable app/layout” result before pruning UI files.

### 2026-09-21 — 0.32.0 released as “Limpieza de Primavera”
- Shipped the design-admin removal and cleanup as a minor release despite its `chore:` commits; no migration was included.

### 2026-09-21 — Dead code and rejected documentation patterns removed
- Removed 39 unreachable files and 22 unused dependencies, kept React's runtime peer, and rewrote setup/troubleshooting docs after finding tutorials for packages and versions the project no longer used.

### 2026-09-21 — Documentation pass and journal compaction
- Moved the design reference to Obsidian, corrected conflicting agent docs, compacted 83 journal entries to 15 full plus 68 summaries, retained 25 unused copy-paste UI files, and removed the CSV importer only after Lux confirmed it was no longer wanted despite the initial false-positive reachability scan.

### 2026-09-21 — 0.31.1 released and main caught up
- Released the environment badge fix and merged `develop` into `main`; deleting the feature branch was blocked by GitHub 403, which was recorded rather than retried indefinitely.

### 2026-09-21 — Environment badge placement corrected
- Moved the badge out of the wordmark after visual comparison at real widths; fixed the wrong placement rather than shortening labels, and recorded a stale Turbopack route-manifest failure.

### 2026-09-21 — Environment badges measured across widths
- Unified badge geometry and naming; corrected an instrument that measured allotted width rather than overflow, kept the explicitly requested English operational labels, and queued the then-overdue journal compaction.

### 2026-09-21 — Demo identity added to login
- Added demo credentials/banner across auth pages and removed a promise that demo data is periodically deleted; browser capture verified the login and dashboard copy.

### 2026-09-21 — 0.31.0 made the project public
- Released the demo infrastructure and documentation without claiming a household-facing feature; version locations were later reduced from four to three.

### 2026-09-21 — Published demo password no longer opened admin
- Rotated the live demo credentials and made demo seeding generate unguessable passwords; caught an undefined variable before shipping and recorded that the local auth shim could not verify passwords.

### 2026-09-21 — Public-demo README corrected
- Fixed six factual errors and verified links/settings; the first reseed used a stale checkout, which the data exposed before a corrected reseed.

### 2026-09-21 — Demo 500 traced to missing environment variables
- Runtime logs identified absent Supabase configuration; removed the last `[v0]` log, while the Vercel connector's 403 left environment setup and redeploy as explicit open work.

### 2026-09-21 — Branching model documented; demo fails closed
- Established `develop` for feature work and `main` for releases; recorded the unseeded demo's no-service-key setup block and the still-wrong PR #120 target.

### 2026-09-20 — Demo reset stopped deleting the system placeholder
- Fixed `--reset` to preserve the placeholder, cleared stale demo data only after approval, and documented Vercel settings still blocked by read-only access.

### 2026-09-20 — Demo project creation blocked; safe reseed path added
- Added guarded `03-clear-seed.sql` rather than weakening remote-seed safeguards; the full clear/reseed loop passed locally, while Vercel project creation remained 403-blocked.

### 2026-09-20 — Screenshot run exposed four seed defects
- Corrected doubled cost basis, buy signs, valuation continuity, missing projections and reset order; verified locally and recorded the registry egress block that required a temporary rendering shim.

### 2026-09-20 — Demo schema installed out of band
- Avoided `db push` because the shared blog migration ledger would be damaged; schema matched a local replay, while the demo remained unseeded and omitted some nonfunctional comments.

### 2026-09-20 — Demo member changed to viewer to remove service key
- Made the crypto-price read cookie-aware, switched the published account to viewer, and verified RLS with JWT impersonation; rejected keeping public member writes dependent on a service-role key.

### 2026-09-20 — Demo baseline and anti-vandalization controls added
- Added demo gating and hourly baseline restore, verified visitor edits/deletes roll back, and recorded the remaining public-demo member-write risk that Route B later resolved.

### 2026-09-20 — Invite-only registration, and preparing to go public

- Invite-only registration, first-run setup wizard, and two closed holes shipped as 0.30.0. **Ruled out** a second Vercel/Supabase account to reset the free quota: the two-project cap is written per person, and abusing it risks the account that holds production.
- Applied migrations 096–098 to production, after finding the preview environment had already applied some of them. **Ruled out** editing `supabase_migrations.schema_migrations` by hand; renaming the local files achieved the same alignment without writing to the ledger.
- The app stopped sending email entirely. **Ruled out** deleting `/auth/callback` with the rest — Lux pointed out a federated (`signInWithOAuth`) flow would need it unchanged, and he was right.
- Before that: two faults in the confirmation-link flow, one in configuration and one in code. `getRedirectUrl` tested `VERCEL_PROJECT_PRODUCTION_URL` first, but that is set on *every* deployment, so previews confirmed against production. (The whole flow was removed days later; the variable it left behind was finally deleted in 0.31.1.)
- **Password recovery was rebuilt without an inbox**, then reduced again: `changePassword` requires the current password, so a forgotten one needs an admin. **Ruled out** the anonymous request queue — Lux withdrew it himself after raising the pattern.
- **1.0.0 got a definition**: it marks the split between "Lux's household instance" and "the public project", not any single behavioural change. A `feat!` marker I had written was wrong — reaching for significance rather than following the repository's own rule. The already-pushed commit still carries it; rewriting a pushed branch was not done unilaterally.
- Pending invites became visible and regenerable; revoked ones became deletable. **Ruled out** updating a row's `code_hash` in place, which would lose the record of the superseded code — archive over overwrite.
- The household name found its one job, then turned out to be **written by `completeSetup` and read nowhere**; the field was made to do what it says. **Ruled out** putting it in the header lockup, which is a deliberate two-line composition.
- The auth screens joined the design system. **Ruled out** converting sign-up to a modal for now: the same sparse content in a smaller box is still sparse.
- Stopped logging a missing session as a server error. **Ruled out** suppressing it in one module, which leaves the noise for every other path that reads the session.
- Licence, `.env.example`, and a README matched to the code. **Ruled out** adding any of it to `lib/changelog.ts`, which is shown in-app to people who use the household app.
- Secret-scan gate: gitleaks over all refs plus a blob-level pass with project-specific patterns. Zero credentials; one planning doc named a household member and was fixed.
- Docs caught up with the code — four were not merely incomplete but **wrong** (middleware that does not exist, an email confirmation that does not happen, a missing `invites` table, a password reset the app lacks). `pnpm screenshots` became a command. **Ruled out** generating the captures in the agent container: no container runtime, and faking one would have produced a picture of a lie.

### 2026-09-17 — Tri-Swiss phases 4 to 7

- Phase 7 opened on the dashboard: per-user projection settings and the `Saldo actual` hierarchy. **Ruled out** recomputing projections in the browser on toggle, which would duplicate the projection logic client-side.
- Section 03 got a real feed of upcoming milestones. **Ruled out** reusing the notification aggregator — notifications say what needs attention now, the feed says what is coming whether or not it needs anything.
- **A recorded failure, corrected in its own entry:** an earlier conclusion that the Radix hydration mismatch "does not reproduce" was too strong. It was neither fixed nor absent; the trigger is a navigation sequence in a long-lived tab and was never isolated. The earlier entry should not be trusted on this.
- The Phase 6 sweep migrated the unauthenticated surfaces. **Ruled out** trusting a regular expression to find unnamed icon buttons: an arrow function in an attribute contains `>`, which truncates a naive tag match before it reaches `aria-label`.
- The component sample at `/admin/sistema/tri-swiss` was **linked rather than removed** — a live sample on the real stack beat a screenshot while the redesign was in flight. (Superseded in 0.31.1: it shipped to every household instance and the public demo to serve development only, and moved to the Obsidian vault.)
- The sparkline was hand-rolled as accessible SVG and the icon migration retired — 90 files import Lucide and the stroke rule already produced the contract's geometry, so the swap was a large mechanical diff for no visible change.
- Colour stopped being the sole carrier of meaning across badges, tables and charts. **Ruled out** giving each of six subscription states its own non-chromatic treatment, which spends the system's limited signals on a small feature.
- The narrow transaction row became a structured record. **Ruled out** continuing to trim columns: six columns cannot fit 375px, and dropping the type label would have removed the income/expense distinction colour must not carry alone.
- The table's responsive basis moved from the viewport to **its own container** (`@container`). **Ruled out** raising the breakpoint from `xl` to `2xl`, which moves the threshold without fixing the cause — the sidebar takes ~300px, so a viewport-keyed breakpoint reveals columns exactly where they stop fitting.
- The transaction query became tiered (free-text search, period, a disclosure panel, removable chips). **Ruled out** filtering on the client, which breaks URL-as-source-of-truth for filters.
- The transaction list grouped by day with a real end-of-day balance. **Ruled out** summing the visible rows, which would contradict the account's real balance under any filter.
- A date-only value was shifting a day in the display formatter. **Ruled out** formatting at each call site, which leaves the same trap for the next caller.
- Phase 4 page composition ran across the route families; settings, administration and quotation interiors were squared. **Ruled out** patching a call site to hide a Server Component importing a client module — the import was the defect.

### 2026-09-15 — Tri-Swiss foundation, shell and primitives

- The integral Tri-Swiss redesign plan replaced the stale Duotone Swiss notes. **Ruled out** separate redesign PRs and a parallel legacy theme: both preserve visual collisions.
- Tokens and typography landed, then were refined twice from preview feedback. **Ruled out** reverting `font-serif` to Space Mono, which would hide role misuse again.
- Dark border contrast was separated **by information density** — ~30% for repeated rows, 50% for cards, 60% for table headers — after two failed global reductions. **Ruled out** a third global token reduction as repeating the same failed approach.
- The responsive application shell shipped as one composition. **Ruled out** changing page composition or primitives in the same phase, which would blur the checkpoint.
- Shared primitives were aligned over three passes, the last closing gaps a re-audit found: seven dialogs outside the checkpoint routes still omitted `DialogDescription`. **Ruled out** treating a browser pass over three routes as proof that every primitive was aligned.
- Transaction-type badges were kept solid in dark mode. **Ruled out** changing every badge helper from one screenshot.
- The login identity shipped as 0.28.0: an editorial split, a compact theme selector, and the version in its metadata. **Ruled out** a login-specific theme implementation that would duplicate localStorage and root-class behaviour.
- The site backdrop was lifted, extended site-wide, and raised again after review. **Ruled out** regenerating the artwork — the loss was in presentation-layer opacity, not the source image. Four background-generation entries preceded it; the built-in generator returned 1672×941 despite a 4K prompt, so the saved assets are upscaled remasters rather than native 4K.

### 2026-09-14 to 2026-09-15 — Agent instructions and project review

- The agent instruction files were initialized, then given a parity contract and language scope. **Ruled out** a pointer-only architecture reference, on the grounds it would not give standalone guidance. (That reasoning still holds in 0.31.1, where the duplication was made mechanical rather than removed — `scripts/validate-agent-parity.mjs`.)
- A project state review recorded that TD-001, soft-delete profiles, is deliberately deferred rather than an oversight.

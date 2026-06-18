# Plan de finalización — Sistema multi-cuenta v0.9.0

## Objetivo

Completar y endurecer el sistema multi-cuenta para que las cuentas sean una dimensión financiera consistente en transacciones, transferencias, activos, proyecciones, balances, permisos y administración.

La implementación debe conservar un libro mayor con signo y sumar un perímetro configurable de balance mediante `accounts.impacts_balance`.

## Decisiones funcionales

### Saldo firmado

Todas las cuentas conservan un saldo matemático firmado:

```text
saldo = saldo inicial + ingresos + transferencias entrantes - gastos - transferencias salientes
```

Para tarjetas de crédito:

- Saldo negativo: deuda pendiente.
- Saldo cero: tarjeta saldada.
- Saldo positivo: crédito a favor.
- La deuda mostrada se calcula como `max(0, -saldo)`.
- Los pagos se registran como transferencias entrantes y acercan el saldo a cero.

### Fecha del saldo inicial

`initial_balance_date` representa el inicio del libro mayor de la cuenta. Solo se consideran movimientos cuya `transaction_date` sea igual o posterior a esa fecha.

Las cuentas creadas para migrar datos históricos deben usar una fecha suficientemente antigua para no excluir movimientos existentes.

### Perímetro de balance

Cada cuenta incorpora:

```text
impacts_balance boolean not null default true
```

Reglas:

- El saldo propio y los movimientos de una cuenta se calculan siempre.
- Una cuenta con `impacts_balance = false` queda fuera de los balances globales y resúmenes patrimoniales.
- Sus transacciones continúan visibles en historial, detalle y análisis por cuenta.
- En transferencias internas:
  - incluida → incluida: impacto global neto cero;
  - excluida → excluida: impacto global neto cero;
  - incluida → excluida: disminuye el balance global;
  - excluida → incluida: aumenta el balance global.
- Para registros históricos sin cuenta suficiente, se conserva el comportamiento de `is_balance_deducting`.

## Fase 1 — Integridad contable y esquema

- [x] Agregar migración correctiva con `accounts.impacts_balance`.
- [x] Extender `pending_edits.resource_type` para incluir `account`.
- [x] Corregir fechas iniciales de las cuentas sembradas.
- [x] Crear utilidades puras para calcular saldos por cuenta.
- [x] Aplicar `initial_balance_date` al cálculo.
- [x] Mantener saldos negativos de tarjeta y corregir su interpretación visual.
- [x] Calcular deuda como `max(0, -balance)`.
- [x] Mantener cuentas inactivas en resúmenes mientras impacten balance.
- [x] Excluir cuentas con `impacts_balance = false` de resúmenes generales.
- [x] Corregir la aprobación de eliminación de cuentas.
- [x] Evitar parsear campos DateOnly con `new Date()`.

## Fase 2 — Validación y permisos

- [x] Crear esquemas Zod para creación y actualización de cuentas.
- [x] Validar nombre, tipo, moneda, monto, fecha, color y notas.
- [x] Validar cuenta origen y destino en mutaciones de transacciones.
- [x] Exigir destino en transferencias entre cuentas propias.
- [x] Impedir que origen y destino sean iguales.
- [x] Validar compatibilidad entre categoría y tipo de cuenta.
- [x] Limpiar `destination_account_id` en operaciones que no sean transferencias internas.
- [x] Aplicar `resolveEditMode()` a cuentas.
- [x] Soportar solicitudes de edición de cuentas de punta a punta.
- [x] Resolver permisos según propiedad propia, de otro miembro o de administrador.
- [x] Mantener administradores sin restricciones y viewers en solo lectura.

## Fase 3 — Consultas y balances globales

- [x] Reemplazar consultas por cuenta por una carga agrupada.
- [x] Calcular todos los saldos con un número fijo de consultas.
- [x] Reutilizar el resultado en `/cuentas` y Dashboard.
- [x] Aplicar el perímetro de balance al balance acumulado.
- [x] Aplicarlo a balances mensuales y anuales.
- [x] Aplicarlo a proyecciones.
- [x] Aplicarlo al resumen de cuentas y deuda de tarjetas.
- [x] Definir y aplicar de forma consistente el alcance `all` / `mine`.
- [x] Mantener el detalle individual de cuentas excluidas.

## Fase 4 — Experiencia de usuario

- [x] Agregar switch “Impacta en el balance” al formulario de cuenta.
- [x] Mostrar badge “Excluida del balance” en tarjetas y detalle.
- [x] Explicar el saldo inicial negativo para tarjetas.
- [x] Mostrar deuda, saldada o crédito a favor según el signo.
- [x] Mantener cuentas inactivas visibles en movimientos históricos.
- [x] No permitir nuevos movimientos hacia cuentas inactivas.
- [x] Resetear selectores inválidos al cambiar tipo o categoría.
- [x] Exigir cuenta cuando corresponda al nuevo modelo.
- [x] Verificar transferencias, proyecciones y activos vinculados.
- [ ] Validar layouts desde mobile hasta monitores grandes.

## Fase 5 — Pruebas

- [x] Saldo de efectivo/banco con ingresos y gastos.
- [x] Gasto de tarjeta produce saldo negativo.
- [x] Pago de tarjeta acerca el saldo a cero.
- [x] Reembolso o sobrepago produce crédito positivo.
- [x] Transferencia interna afecta ambas cuentas.
- [x] Transferencias que cruzan el perímetro afectan el balance global.
- [x] Transferencias dentro del mismo perímetro tienen impacto global cero.
- [x] Cuentas ARS y USD usan su columna monetaria correspondiente.
- [x] Se respeta `initial_balance_date`.
- [x] Cuentas excluidas no entran en resúmenes; las inactivas permanecen.
- [x] Aprobación de eliminación apunta a `accounts`.
- [x] Modos `allow`, `request` y `block` funcionan para cuentas.
- [x] Validaciones de cuenta y transferencia rechazan combinaciones inválidas.
- [x] Ordenamiento DateOnly no depende de la zona horaria.

## Fase 6 — Documentación y release

- [x] Actualizar esquema de base de datos.
- [x] Documentar arquitectura y reglas de balance por cuenta.
- [x] Actualizar guía de desarrollo y contexto del proyecto.
- [ ] Actualizar contrato de fechas si se agrega un comparador reutilizable.
- [x] Ajustar changelog de v0.9.0 con semántica final.
- [x] Mantener `APP_VERSION` y `package.json` en `0.9.0`.

## Verificación final

```bash
pnpm test
pnpm lint
pnpm lint:dates
pnpm build
```

Además:

- Aplicar migraciones incrementalmente con `supabase migration up`.
- Validar un entorno limpio con `supabase db reset`.
- Probar flujos principales en navegador y en todos los breakpoints relevantes.

## Auditoría integral posterior a implementación

La auditoría transversal del 17 de junio de 2026 detectó que varias casillas
anteriores validaban el camino principal, pero no todos los puntos de entrada ni
los invariantes del sistema. Esta sección reemplaza cualquier casilla previa que
entre en conflicto con ella.

### Bloqueantes contables y de integridad

- [x] Unificar dashboard, balances, proyecciones y saldos acumulados sobre una
  única semántica consciente del perímetro.
- [x] Mantener las cuentas inactivas dentro del balance mientras
  `impacts_balance = true`; `is_active` solo bloquea nuevos movimientos.
- [x] Proteger conciliaciones iniciales en base de datos, acciones directas y
  flujos de aprobación.
- [x] Evitar conciliaciones de valor cero y excluirlas de rankings analíticos.
- [x] Validar transferencias internas en ambas monedas nativas y prohibir
  origen/destino iguales también en base de datos.
- [x] Separar deuda de tarjetas por moneda.
- [x] Corregir la vinculación de las categorías de tarjeta existentes.
- [x] Proteger las categorías internas contra edición, desactivación y borrado.

### Ciclo de vida, seguridad y portabilidad

- [x] Hacer que “limpiar todos los datos” incluya cuentas y preserve los
  invariantes de conciliación.
- [x] Reasignar cuentas al usuario eliminado del sistema.
- [x] Validar activos con Zod, permisos y cuentas de inversión en servidor.
- [x] Hacer que importación/exportación preserve cuentas, transferencias,
  dirección, impacto y filas generadas por el sistema.
- [x] Exigir rol administrador en exportación y limpieza global.
- [x] Alinear proyecciones con el alcance de datos `all` / `mine`.
- [x] Endurecer RLS para que la matriz de permisos no pueda eludirse desde el
  cliente.

### Experiencia de cuenta como dimensión principal

- [x] Agregar filtro por cuenta al libro mayor.
- [x] Incluir relaciones de cuenta en APIs y tablas de proyecciones.
- [x] Mantener cuentas de inversión inactivas identificables en activos.
- [x] Corregir etiquetas y subtotales de ajustes de perímetro.
- [x] Verificar por inspección responsive cuentas, activos, transacciones,
  balances y proyecciones desde
  mobile hasta monitores grandes.

### Criterio de cierre

- [x] Tests unitarios cubren perímetro, cuentas inactivas, transferencias
  cruzadas y múltiples monedas.
- [ ] Agregar una suite de integración con Supabase para limpieza, aprobaciones,
  import/export y triggers protegidos.
- [x] TypeScript, ESLint, contrato de fechas, tests y build pasan.
- [ ] Migraciones pasan incrementalmente y desde una base limpia.
- [ ] Flujos principales verificados en navegador.

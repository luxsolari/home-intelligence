# Esquema de Base de Datos

Esta documentación describe el esquema completo de la base de datos PostgreSQL de Home Intelligence, incluyendo tablas, relaciones, políticas RLS y funciones.

## Visión General

Home Intelligence utiliza las siguientes tablas principales en Supabase PostgreSQL:

1. `profiles` - Perfiles de usuario
2. `transactions` - Transacciones financieras
3. `categories` - Categorías de transacciones
4. `exchange_rates` - Tipos de cambio
5. `subscriptions` - Suscripciones recurrentes
6. `assets` - Activos e inversiones
7. `settings` - Configuración de la aplicación
8. `accounts` - Cuentas financieras y perímetro de balance
9. `pending_deletions` - Solicitudes de eliminación
10. `pending_edits` - Solicitudes de edición
11. `member_permissions` - Reglas de edición por recurso y usuario
12. `invites` - Códigos de registro de un solo uso
13. `investment_movements` - Historial de operaciones de las carteras
14. `dual_investments` - Contratos de inversión dual
15. `investment_history_corrections` - Auditoría de correcciones del historial

### Correcciones del historial de inversiones

`correct_investment_movement(movement_id, correction, request_id)` modifica o
elimina un movimiento y concilia en la misma transacción sus posiciones, su par
entre carteras y su contrato dual, cuando existen. Valida la identidad y los
permisos del actor, la versión de las filas y los valores actuales corregidos
de todas las posiciones vinculadas. `investment_movement_dependency_ids` obtiene
las operaciones posteriores conectadas por swaps, pares entre carteras y
contratos duales; el RPC exige revisar cada una y actualizarlas en el mismo
cambio. Una dependencia omitida o desactualizada rechaza la operación. Graba el estado
anterior y la propuesta en `investment_history_corrections`, una tabla con RLS
de lectura para administradores y participantes de la corrección; los clientes
no pueden escribirla directamente. `pending_edits` también acepta
`investment_movement` para las solicitudes que requieren aprobación.
Los contratos duales liquidados o encadenados se deshacen desde las filas
posteriores antes de eliminar una fila anterior; el RPC no los borra en cascada.

## Cuentas financieras

`accounts` representa efectivo, bancos, billeteras digitales, tarjetas de crédito y cuentas de inversión.

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | Identificador de la cuenta |
| `name` | VARCHAR(100) | Nombre visible |
| `type` | VARCHAR(50) | `cash`, `bank`, `digital_wallet`, `credit_card`, `savings`, `investment` o `legacy` |
| `currency` | VARCHAR(10) | Moneda nativa: ARS o USD |
| `initial_balance` | DECIMAL(14,2) | Saldo de apertura firmado |
| `initial_balance_date` | DATE | Inicio del libro mayor de la cuenta |
| `impacts_balance` | BOOLEAN | Incluye o excluye la cuenta del perímetro global |
| `color` | VARCHAR(7) | Color identificatorio |
| `is_active` | BOOLEAN | Controla si admite nuevos movimientos |
| `created_by` / `updated_by` | UUID | Auditoría contra `profiles` |

Relaciones:

- `transactions.account_id` identifica la cuenta propia u origen.
- `transactions.destination_account_id` identifica el destino de una transferencia interna, o de un
  gasto "pseudotransferencia" (ver más abajo).
- `assets.account_id` vincula un activo con una cuenta de inversión.
- Las FK usan `ON DELETE SET NULL` para preservar el historial.

El saldo se calcula como:

```text
saldo inicial + ingresos + transferencias entrantes - gastos - transferencias salientes
```

Las tarjetas usan la misma convención firmada: saldo negativo es deuda y saldo positivo es crédito a favor.
`impacts_balance = false` no elimina movimientos ni modifica el saldo individual; solo los excluye de balances y resúmenes globales.

Cada cuenta posee una transacción de conciliación automática marcada con
`transactions.is_account_opening_balance`. Esa fila hace visible el saldo
inicial en el historial y en los balances globales. Los cálculos del saldo
individual la omiten porque `accounts.initial_balance` ya representa el mismo
monto. Un trigger mantiene la conciliación sincronizada al crear, editar o
eliminar la cuenta.

Las conciliaciones de valor cero no generan fila. `UPDATE` y `DELETE` directos
sobre una conciliación se rechazan en base de datos; solo el trigger de
`accounts` puede sincronizarlas.

Las cuentas `investment` creadas desde Activos usan `impacts_balance = false`
por defecto. Al vincular un activo, un trigger crea una transacción interna
`is_asset_deployment = true` que reduce el efectivo disponible de la cartera.
Ese movimiento participa del saldo individual, pero se excluye de ingresos,
gastos y balances globales.

Las cuentas `savings` se administran desde Cuentas, mantienen efectivo sin
posiciones vinculadas y usan `impacts_balance = true` por defecto. Una cuenta de
inversión solo puede convertirse en ahorro cuando no tiene activos ni
despliegues; una cuenta de ahorro puede convertirse en inversión conservando su
historial.

Las categorías internas usan `categories.is_system = true`. No pueden editarse,
desactivarse ni eliminarse. Esto protege tanto la transferencia entre cuentas
propias como las categorías de conciliación.

Restricciones adicionales:

- origen y destino deben ser diferentes;
- `destination_account_id` solo es válido cuando la categoría tiene
  `is_internal_transfer = true` (transferencias y gastos "pseudotransferencia");
- `categories.links_to_account_type` solo admite tipos de cuenta conocidos;
- categorías de gasto/transferencia pueden restringirse a un tipo de cuenta
  específico (`links_to_account_type`/`links_to_destination_account_type`)
  desde Configuración → Categorías → "Valores por defecto"; una categoría de
  gasto o transferencia puede además marcarse como "entre dos cuentas propias"
  (`is_internal_transfer`) para habilitar el selector de cuenta destino en el
  formulario de transacciones — sin eso, se comporta como una categoría de una
  sola cuenta.
- **Gastos "pseudotransferencia"**: una categoría de gasto con
  `is_internal_transfer = true` mueve dinero entre dos cuentas propias (ej.
  pagar una tarjeta de crédito) pero sigue contando como gasto en los
  reportes/presupuestos. A nivel de saldo global se comporta como una
  transferencia — si ambas cuentas integran el balance, el efecto neto es
  cero (el efectivo se convierte en menos deuda, no sale del perímetro) —
  pero `totals.expense` solo mira la cuenta origen, así que el gasto se sigue
  contabilizando igual que cualquier otro.

## Diagrama de Relaciones

```
┌─────────────┐
│   profiles  │
│ (usuarios)  │
└──────┬──────┘
       │ 1
       │
       │ N
 ┌─────┴──────────────────────────────────┐
 │                                        │
 │  ┌──────────────┐    ┌──────────────┐ │
 │  │ transactions │    │  categories  │ │
 │  └──────┬───────┘    └──────────────┘ │
 │         │ N                            │
 │         │ 1                            │
 │  ┌──────┴───────┐                     │
 │  │  categories  │                     │
 │  └──────────────┘                     │
 │                                        │
 │  ┌──────────────┐                     │
 │  │subscriptions │                     │
 │  └──────────────┘                     │
 │                                        │
 │  ┌──────────────┐                     │
 │  │   assets     │                     │
 │  └──────────────┘                     │
 │                                        │
 │  ┌──────────────┐                     │
 │  │exchange_rates│                     │
 │  └──────────────┘                     │
 └────────────────────────────────────────┘

         ┌──────────────┐
         │   settings   │
         └──────────────┘
```

## Tablas Detalladas

### 1. profiles

Almacena información de los usuarios registrados.

```sql
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  role TEXT DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  avatar_color TEXT DEFAULT '#3b82f6',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK, referencia a auth.users |
| `full_name` | TEXT | Nombre completo del usuario |
| `role` | TEXT | Rol: 'admin' o 'member' |
| `avatar_color` | TEXT | Color hex para avatar |
| `created_at` | TIMESTAMPTZ | Fecha de creación |
| `updated_at` | TIMESTAMPTZ | Última actualización |

**Índices:**
- PRIMARY KEY en `id`

**RLS Policies:**
- `profiles_select_all`: Todos los autenticados pueden leer
- `profiles_insert_service`: Solo service_role puede insertar
- `profiles_update_own`: Usuarios pueden actualizar su propio perfil
- `profiles_delete_admin`: Solo admins pueden eliminar

**Triggers:**
- `handle_new_user`: Auto-crea profile al registrarse
- `set_first_user_admin`: Primer usuario se convierte en admin

### 2. transactions

Registra todas las transacciones financieras.

```sql
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  description VARCHAR(255),
  amount_ars NUMERIC(12, 2) NOT NULL,
  amount_usd_oficial NUMERIC(12, 2) DEFAULT 0,
  amount_usd_crypto NUMERIC(12, 2) DEFAULT 0,
  transaction_type transaction_type_enum NOT NULL,
  transaction_date DATE NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Enum Types:**
```sql
CREATE TYPE transaction_type_enum AS ENUM ('expense', 'income', 'transfer');
```

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK |
| `category_id` | UUID | FK a categories |
| `description` | VARCHAR(255) | Descripción breve |
| `amount_ars` | NUMERIC(12,2) | Monto en pesos argentinos |
| `amount_usd_oficial` | NUMERIC(12,2) | Monto en USD oficial |
| `amount_usd_crypto` | NUMERIC(12,2) | Monto en USD crypto |
| `transaction_type` | ENUM | 'expense', 'income', 'transfer' |
| `transaction_date` | DATE | Fecha de la transacción |
| `month` | INTEGER | Mes (1-12) |
| `year` | INTEGER | Año |
| `notes` | TEXT | Notas adicionales |
| `created_by` | UUID | FK a profiles |
| `created_at` | TIMESTAMPTZ | Fecha de creación |
| `updated_at` | TIMESTAMPTZ | Última actualización |
| `is_projected` | BOOLEAN | Flag indicating if transaction is a projected/forecast entry |
| `is_account_opening_balance` | BOOLEAN | Conciliación automática del saldo inicial |
| `is_asset_deployment` | BOOLEAN | Conversión interna de efectivo a posición |
| `asset_id` | UUID | Activo que originó el despliegue |
| `account_id` | UUID | Cuenta origen o asociada |
| `destination_account_id` | UUID | Cuenta destino de una transferencia interna |

**Índices:**
- PRIMARY KEY en `id`
- INDEX en `category_id`
- INDEX en `transaction_date`
- INDEX en `(year, month)`
- INDEX en `created_by`

**RLS Policies:**
- `transactions_select_all`: Autenticados pueden leer
- `transactions_insert_auth`: Autenticados pueden crear
- `transactions_update_all`: Todos pueden actualizar sus propias
- `transactions_delete_admin`: Solo admins pueden eliminar

Las categorías de transferencia pueden fijar tanto
`links_to_account_type` como `links_to_destination_account_type`. Las parejas
de Ahorros admiten únicamente cuentas `savings`; las parejas de Cuenta de
Inversión admiten únicamente cuentas `investment`. El extremo opuesto excluye
ambos tipos especiales.

### 3. categories

Categorías para clasificar transacciones.

```sql
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  type transaction_type_enum NOT NULL,
  color VARCHAR(7) DEFAULT '#3b82f6',
  icon VARCHAR(50) DEFAULT 'CircleDollarSign',
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(name, type)
);
```

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK |
| `name` | VARCHAR(100) | Nombre de la categoría |
| `type` | ENUM | Tipo: 'expense', 'income', 'transfer' |
| `color` | VARCHAR(7) | Color hex |
| `icon` | VARCHAR(50) | Nombre del icono de Lucide |
| `sort_order` | INTEGER | Orden de visualización |
| `is_active` | BOOLEAN | Si está activa |
| `created_by` | UUID | FK a profiles |
| `created_at` | TIMESTAMPTZ | Fecha de creación |
| `updated_at` | TIMESTAMPTZ | Última actualización |

**Constraints:**
- UNIQUE en `(name, type)`

**RLS Policies:**
- `categories_select_all`: Todos pueden leer
- `categories_insert_admin`: Solo admins pueden crear
- `categories_update_admin`: Solo admins pueden actualizar
- `categories_delete_admin`: Solo admins pueden eliminar

### 4. exchange_rates

Tipos de cambio históricos.

```sql
CREATE TABLE public.exchange_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rate_type VARCHAR(50) NOT NULL,
  buy_rate NUMERIC(10, 4) NOT NULL,
  sell_rate NUMERIC(10, 4) NOT NULL,
  spread NUMERIC(10, 4) GENERATED ALWAYS AS (sell_rate - buy_rate) STORED,
  source VARCHAR(20) DEFAULT 'manual',
  recorded_at DATE NOT NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Rate Types:**
- `usd_oficial`: Dólar oficial
- `usd_crypto`: Dólar crypto/blue
- `usd_tarjeta`: Dólar tarjeta
- `usd_mep`: Dólar MEP

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK |
| `rate_type` | VARCHAR(50) | Tipo de cambio |
| `buy_rate` | NUMERIC(10,4) | Cotización de compra |
| `sell_rate` | NUMERIC(10,4) | Cotización de venta |
| `spread` | NUMERIC(10,4) | Diferencia (computed) |
| `source` | VARCHAR(20) | 'api' o 'manual' |
| `recorded_at` | DATE | Fecha de la cotización |
| `created_by` | UUID | FK a profiles |
| `created_at` | TIMESTAMPTZ | Fecha de creación |

**Índices:**
- PRIMARY KEY en `id`
- INDEX en `(rate_type, recorded_at)`

**RLS Policies:**
- `exchange_rates_select_all`: Todos pueden leer
- `exchange_rates_insert_admin`: Solo admins pueden crear
- `exchange_rates_update_admin`: Solo admins pueden actualizar
- `exchange_rates_delete_admin`: Solo admins pueden eliminar

### 5. subscriptions

Suscripciones y servicios recurrentes.

```sql
CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_name VARCHAR(100) NOT NULL,
  category VARCHAR(100),
  description TEXT,
  cost_usd NUMERIC(10, 2) NOT NULL,
  cost_ars NUMERIC(10, 2) DEFAULT 0,
  period subscription_period_enum DEFAULT 'monthly',
  payment_method VARCHAR(50),
  renewal_date DATE,
  is_active BOOLEAN DEFAULT true,
  is_trial BOOLEAN DEFAULT false,
  trial_end_date DATE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Enum Types:**
```sql
CREATE TYPE subscription_period_enum AS ENUM ('monthly', 'annual');
```

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK |
| `service_name` | VARCHAR(100) | Nombre del servicio |
| `category` | VARCHAR(100) | Categoría (streaming, software, etc) |
| `description` | TEXT | Descripción |
| `cost_usd` | NUMERIC(10,2) | Costo en USD |
| `cost_ars` | NUMERIC(10,2) | Costo en ARS |
| `period` | ENUM | 'monthly' o 'annual' |
| `payment_method` | VARCHAR(50) | Método de pago |
| `renewal_date` | DATE | Próxima renovación |
| `is_active` | BOOLEAN | Si está activa |
| `is_trial` | BOOLEAN | Si es trial |
| `trial_end_date` | DATE | Fin del trial |
| `created_by` | UUID | FK a profiles |
| `created_at` | TIMESTAMPTZ | Fecha de creación |
| `updated_at` | TIMESTAMPTZ | Última actualización |

**RLS Policies:**
- `subscriptions_select_all`: Autenticados pueden leer
- `subscriptions_insert_auth`: Autenticados pueden crear
- `subscriptions_update_all`: Todos pueden actualizar
- `subscriptions_delete_admin`: Solo admins pueden eliminar

### 6. assets

Activos e inversiones.

```sql
CREATE TABLE public.assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  amount_usd NUMERIC(12, 2) NOT NULL,
  amount_ars NUMERIC(12, 2) DEFAULT 0,
  asset_type VARCHAR(50),
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  quantity NUMERIC,
  ticker TEXT,
  platform VARCHAR(100),
  notes TEXT,
  last_updated TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Asset Types:**
- Crypto
- Stocks
- Bonds
- Cash
- Real Estate
- Otros

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK |
| `name` | VARCHAR(100) | Nombre del activo |
| `amount_usd` | NUMERIC(12,2) | Valor en USD |
| `amount_ars` | NUMERIC(12,2) | Valor en ARS |
| `asset_type` | VARCHAR(50) | Tipo de activo |
| `account_id` | UUID | Cartera de inversión vinculada |
| `quantity` | NUMERIC | Cantidad de unidades para valuación automática |
| `ticker` | TEXT | Símbolo buscado en `crypto_prices` |
| `deployment_amount_native` | NUMERIC | Costo histórico desplegado en moneda nativa |
| `platform` | VARCHAR(100) | Plataforma/broker |
| `notes` | TEXT | Notas adicionales |
| `last_updated` | TIMESTAMPTZ | Última actualización de valor |
| `created_by` | UUID | FK a profiles |
| `created_at` | TIMESTAMPTZ | Fecha de creación |
| `updated_at` | TIMESTAMPTZ | Última actualización |

**RLS Policies:**
- `assets_select_all`: Autenticados pueden leer
- `assets_insert_auth`: Autenticados pueden crear
- `assets_update_all`: Todos pueden actualizar
- `assets_delete_admin`: Solo admins pueden eliminar

La eliminación directa de una posición desde `/activos` usa el RPC
`delete_investment_asset`, que permite a un miembro borrar una posición propia
solo cuando `member_permissions` autoriza `asset = allow`. El RPC también
rechaza posiciones vinculadas a una inversión dual. La eliminación de una
cartera y de un contrato dual usa RPCs equivalentes, con `account` y `asset`
respectivamente; la baja de una cartera limpia sus movimientos asociados en
una sola transacción.

**Triggers:**
- `sync_asset_deployment_transaction`: crea o elimina atómicamente el movimiento
  de despliegue cuando cambia `account_id`. Un cambio de valuación sin cambio de
  cartera no modifica el costo histórico. Bloquea la cuenta durante la
  validación y rechaza despliegues superiores al efectivo disponible.

### 7. settings

Configuración general de la aplicación.

```sql
CREATE TABLE public.settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(100) UNIQUE NOT NULL,
  value TEXT,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK |
| `key` | VARCHAR(100) | Clave de configuración |
| `value` | TEXT | Valor |
| `description` | TEXT | Descripción |
| `created_at` | TIMESTAMPTZ | Fecha de creación |
| `updated_at` | TIMESTAMPTZ | Última actualización |

**Settings existentes:**
- `app_tagline`: Subtítulo descriptivo de la aplicación
- `theme`: Tema (light/dark)
- Otros según necesidad

**RLS Policies:**
- `settings_select_all`: Todos pueden leer
- `settings_insert_admin`: Solo admins pueden crear
- `settings_update_admin`: Solo admins pueden actualizar
- `settings_delete_admin`: Solo admins pueden eliminar

### 8. invites

Códigos de registro de un solo uso. El registro es **sólo por invitación**: no
hay alta abierta, y el rol sale de la invitación y no del formulario.

```sql
CREATE TABLE public.invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT UNIQUE NOT NULL,
  email TEXT,
  role TEXT NOT NULL CHECK (role IN ('member', 'viewer')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ,
  redeemed_by UUID REFERENCES public.profiles(id),
  revoked_at TIMESTAMPTZ
);
```

**Columnas:**

| Columna | Tipo | Descripción |
|---------|------|-------------|
| `id` | UUID | PK |
| `code_hash` | TEXT | SHA-256 del código. El texto plano existe una sola vez, en la respuesta a quien lo crea |
| `email` | TEXT | Dirección a la que queda atada la invitación |
| `role` | TEXT | `member` o `viewer`. `admin` está ausente a propósito |
| `created_by` | UUID | Admin que la emitió |
| `expires_at` | TIMESTAMPTZ | Vencimiento elegido al crearla |
| `redeemed_at` / `redeemed_by` | TIMESTAMPTZ / UUID | Cuándo y quién la usó |
| `revoked_at` | TIMESTAMPTZ | Revocación. Las invitaciones se archivan, no se borran |

**Por qué `admin` no es un rol invitable:** el único camino a administrador es la
configuración inicial en `/auth/setup`, que deja de ser pública en cuanto existe
un perfil. Una invitación no puede crear administradores.

**El canje es la propia escritura.** No se lee la fila y después se actualiza:
se hace un `UPDATE ... WHERE redeemed_at IS NULL` sin revocar y sin vencer, y
quien recibe la fila ganó. Dos personas corriendo con el mismo código no pueden
ganar las dos, y si la creación de la cuenta falla después, el canje se libera en
vez de gastarse.

**Dónde vive la lógica:** `lib/invites.ts`, deliberadamente **fuera** de cualquier
módulo `"use server"`. Cada export de un módulo `"use server"` se convierte en un
endpoint invocable, y el canje no debe serlo. La administración (crear, listar,
revocar, regenerar) sí vive en `lib/actions/invites.ts`.

**RLS Policies:** admin-only en los cuatro comandos. El canje corre del lado del
servidor con el cliente de servicio, así que quien se registra nunca necesita leer
la tabla y no puede enumerarla.

**Estados derivados** (`InviteStatus` en `lib/types.ts`): `pending`, `redeemed`,
`revoked`, `expired`. La lista en *Administración → Usuarios* separa `Pendientes`
—lo que todavía espera una decisión— de `Historial`.

## Funciones PostgreSQL

### is_onboarding_complete()

Verifica si hay al menos un usuario registrado (onboarding completado).

```sql
CREATE OR REPLACE FUNCTION public.is_onboarding_complete()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.profiles LIMIT 1);
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_onboarding_complete() TO anon;
GRANT EXECUTE ON FUNCTION public.is_onboarding_complete() TO authenticated;
```

**Uso:**
- Determinar si mostrar mensaje de "Crear admin" o "Crear cuenta"
- Decidir si auto-confirmar primer usuario

## Triggers

### handle_new_user

Crea automáticamente un profile cuando se registra un usuario.

```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_color)
  VALUES (
    new.id,
    COALESCE(new.raw_user_meta_data->>'full_name', 'Usuario'),
    '#' || lpad(to_hex(floor(random() * 16777215)::int), 6, '0')
  );
  RETURN new;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

### set_first_user_admin

Convierte al primer usuario en administrador.

```sql
CREATE OR REPLACE FUNCTION public.set_first_user_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  user_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO user_count FROM public.profiles;
  
  IF user_count = 1 THEN
    new.role := 'admin';
  ELSE
    new.role := 'member';
  END IF;
  
  RETURN new;
END;
$$;

CREATE TRIGGER before_profile_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_first_user_admin();
```

## Migraciones

Los scripts de migración están en `/scripts/` y deben ejecutarse en orden:

1. `013_create_profiles.sql` - User profiles table
2. `014_add_created_by.sql` - Add creator tracking
3. `015_enable_rls.sql` - Row Level Security policies
4. `016_fix_created_by_fk.sql` - Fix created_by foreign keys

## Índices Recomendados

Para mejorar performance en queries comunes:

```sql
-- Transacciones por fecha
CREATE INDEX idx_transactions_date ON transactions(transaction_date DESC);

-- Transacciones por usuario
CREATE INDEX idx_transactions_created_by ON transactions(created_by);

-- Transacciones por mes/año
CREATE INDEX idx_transactions_year_month ON transactions(year DESC, month DESC);

-- Cotizaciones por tipo y fecha
CREATE INDEX idx_exchange_rates_type_date ON exchange_rates(rate_type, recorded_at DESC);

-- Categorías activas
CREATE INDEX idx_categories_active ON categories(is_active) WHERE is_active = true;
```

## Backup y Restore

### Backup

```bash
# Con Supabase CLI
supabase db dump > backup.sql

# Manualmente desde Supabase Dashboard
# Project > Settings > Database > Backups
```

### Restore

```bash
# Con Supabase CLI
supabase db push backup.sql

# O ejecutar el archivo SQL en SQL Editor
```

## Consideraciones de Seguridad

1. **RLS siempre habilitado**: Nunca desactivar RLS en producción
2. **Service role key segura**: Solo en backend, nunca en cliente
3. **Validación en servidor**: Nunca confiar solo en validación cliente
4. **Auditoría**: created_by rastrea quién creó cada registro
5. **Soft deletes**: Considerar implementar en lugar de DELETE físico

## Performance Tips

1. **Usar índices apropiados** para queries frecuentes
2. **Limitar resultados** con LIMIT en queries grandes
3. **Evitar SELECT ***, seleccionar solo columnas necesarias
4. **Cachear** resultados con SWR en cliente
5. **Pagination** para listas largas

## Próximos Pasos

1. Leer los módulos de `lib/actions/` para ver cómo se consultan estas tablas
2. Consultar [Development Guide](./04-development-guide.md) para patterns
3. Ver [Troubleshooting](./10-troubleshooting.md) si hay problemas con DB

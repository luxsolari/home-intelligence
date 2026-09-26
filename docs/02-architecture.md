# Arquitectura del Sistema

Esta documentación describe la arquitectura técnica de Home Intelligence, sus componentes principales y cómo interactúan entre sí.

## Visión General

Home Intelligence sigue una arquitectura de **aplicación web full-stack** moderna basada en:

- **Frontend**: Next.js 16 con React Server Components (RSC)
- **Backend**: Supabase (PostgreSQL + Auth + Storage)
- **Deployment**: Vercel con edge functions
- **State Management**: Server-driven con SWR para caché cliente

```text
┌─────────────────────────────────────────────────┐
│                  Usuario                        │
└─────────────────┬───────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────┐
│            Vercel Edge Network                  │
│  ┌──────────────────────────────────────────┐   │
│  │      Next.js 16 App Router               │   │
│  │  ┌────────────────────────────────────┐  │   │
│  │  │  React Server Components (RSC)     │  │   │
│  │  │  - Server Actions                  │  │   │
│  │  │  - Streaming SSR                   │  │   │
│  │  └────────────────────────────────────┘  │   │
│  │  ┌────────────────────────────────────┐  │   │
│  │  │  Client Components                 │  │   │
│  │  │  - Interactive UI                  │  │   │
│  │  │  - SWR data fetching               │  │   │
│  │  └────────────────────────────────────┘  │   │
│  └──────────────────────────────────────────┘   │
└─────────────────┬───────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────┐
│              Supabase Backend                   │
│  ┌──────────────────────────────────────────┐   │
│  │  PostgreSQL Database                     │   │
│  │  - Row Level Security (RLS)              │   │
│  │  - Triggers & Functions                  │   │
│  └──────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────┐   │
│  │  Supabase Auth                           │   │
│  │  - JWT tokens                            │   │
│  │  - Email confirmation                    │   │
│  └──────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────┐   │
│  │  Storage (futuro)                        │   │
│  └──────────────────────────────────────────┘   │
└─────────────────────────────────────────────────┘
```

## Capas de la Aplicación

## Arquitectura multi-cuenta

Las cuentas son una dimensión transversal del libro mayor:

- `lib/actions/accounts.ts` concentra CRUD, permisos, consultas agrupadas y saldos.
- `lib/account-balance-utils.ts` contiene las reglas contables puras y testeables.
- Transacciones normales y proyectadas conservan cuenta origen y, para transferencias internas, cuenta destino.
- Los activos pueden vincularse a cuentas de inversión.
- Dashboard, balances y proyecciones respetan `accounts.impacts_balance`.
- Un trigger genera y sincroniza una transacción protegida de conciliación para
  que `initial_balance` participe del libro mayor global sin duplicarse en el
  saldo propio de la cuenta.
- `is_active` solo controla si la cuenta admite movimientos nuevos. Una cuenta
  inactiva sigue formando parte de saldos y resúmenes mientras
  `impacts_balance = true`.
- Las conciliaciones y categorías internas se protegen con triggers de base de
  datos, además de las validaciones de acciones y UI.

### Perímetro de balance

El saldo individual siempre se calcula, incluso si la cuenta está excluida. El toggle `impacts_balance` define únicamente si la cuenta pertenece al perímetro global.

Para transferencias:

- incluida → incluida: impacto global cero;
- excluida → excluida: impacto global cero;
- incluida → excluida: salida del balance;
- excluida → incluida: entrada al balance.

Cuando un registro histórico no tiene contexto completo de cuentas, se conserva el fallback `is_balance_deducting`.

Los totales operativos y el saldo global se calculan con
`aggregateGlobalTotals()`. El saldo incorpora conciliaciones y cruces de
perímetro; ingresos y gastos operativos excluyen cuentas fuera del perímetro y
conciliaciones automáticas.

### Consultas

Las vistas agregadas cargan cuentas y movimientos en lotes y calculan los saldos en memoria. Esto evita consultas repetidas por cada cuenta y mantiene una única semántica contable.

El resumen sólo presenta cifras financieras cuando sus lecturas críticas y la
cotización USD Cripto están disponibles. Si falla una consulta tras renovar la
sesión, muestra un estado temporal con reintento en vez de convertir ARS con
una cotización inventada o presentar valores parciales.

Los formularios que eligen una cuenta para mover dinero muestran su saldo
registrado actual bajo el selector. Las cuentas comunes usan el saldo del libro
mayor; las carteras muestran el efectivo de la moneda elegida, o ARS y USD en
el formulario de transacciones. Ese efectivo se deriva de movimientos de
inversión y transferencias. En proyecciones se muestra el saldo real actual,
no un saldo futuro estimado. El dato orienta y no cambia las reglas de validación.
Al editar una cartera, el efectivo inicial sale del movimiento `opening`;
el efectivo actual se muestra aparte y no reemplaza ese movimiento al guardar.

La exportación CSV conserva cuenta origen/destino, moneda, tipo, perímetro,
dirección de transferencia y estado proyectado. Las conciliaciones automáticas
no se exportan porque se regeneran desde `accounts.initial_balance`.

### 1. Capa de Presentación (Frontend)

#### Next.js App Router

- **Rutas del Dashboard** (`app/(dashboard)/`)
  - Protegidas **a nivel de layout**, no por middleware — ver abajo
  - Usan React Server Components para rendering inicial
  - Datos pre-fetched en el servidor

- **Rutas de Autenticación** (`app/auth/`)
  - Login, Sign-up (por invitación), Setup, Callback
  - Públicamente accesibles, con la excepción de `/auth/setup`, que deja de
    serlo en cuanto `setup_completed` queda escrito
  - Manejo de sesiones con cookies HTTP-only

> **No hay `middleware.ts`.** El `proxy.ts` de la raíz — el nombre que Next.js 16
> le da al middleware, y que el build imprime como `ƒ Proxy (Middleware)` —
> actualiza las cookies de sesión de Supabase y las entrega a los componentes
> del servidor y al navegador. No decide permisos ni redirige. La autenticación
> se hace en los layouts:
> `app/(dashboard)/layout.tsx` llama a `getCurrentProfile()` y redirige a
> `/auth/login` si es null, y `app/(dashboard)/admin/layout.tsx` comprueba
> `profile.role !== "admin"`. No muevas los chequeos al proxy sin revisar esta
> decisión.

#### Componentes

```text
components/
├── ui/                      # shadcn/ui base components
│   ├── button.tsx
│   ├── card.tsx
│   ├── dialog.tsx
│   └── ...
├── dashboard/               # Dashboard específicos
│   ├── overview-cards.tsx
│   ├── monthly-chart.tsx
│   └── recent-transactions.tsx
├── transacciones/          # Módulo de transacciones
│   ├── transaction-form.tsx
│   └── transaction-list.tsx
├── activos/                # Módulo de activos
├── cotizaciones/           # Módulo de cotizaciones
└── configuracion/          # Settings y admin
```

**Principios de diseño de componentes:**

- Composición sobre herencia
- Props tipados con TypeScript
- Server Components por defecto, Client Components cuando sea necesario
- Separación de lógica (hooks) y presentación
- Reutilización mediante patrones como "render props" y "compound components"

### 2. Capa de Lógica de Negocio

#### Server Actions (`lib/actions/`)

Las Server Actions son funciones del servidor que pueden ser llamadas directamente desde componentes cliente.

```typescript
// Ejemplo: lib/actions/transactions.ts
"use server"

export async function createTransaction(data: TransactionInput) {
  const supabase = await createClient()
  const user = await getCurrentUser()
  
  // Validación
  // Lógica de negocio
  // Interacción con DB
  
  revalidatePath("/transacciones")
  return { success: true, data }
}
```

**Server Actions disponibles:**

- `transactions.ts` - CRUD de transacciones
- `categories.ts` - Gestión de categorías
- `assets.ts` - Gestión de activos
- `subscriptions.ts` - Gestión de suscripciones
- `exchange-rates.ts` - Cotizaciones y sincronización
- `profiles.ts` - Gestión de usuarios
- `settings.ts` - Configuración de la app
- `user-count.ts` - Helpers de onboarding

**Ventajas de Server Actions:**

- No necesitan API routes explícitos
- Type-safe end-to-end
- Ejecutan en el servidor (acceso a secrets)
- Integración nativa con formularios
- Revalidación automática de caché

### 3. Capa de Acceso a Datos

#### Clientes de Supabase

**Server Client** (`lib/supabase/server.ts`):

```typescript
// Para Server Components y Server Actions
export async function createClient() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookies) => { /* ... */ }
      }
    }
  )
}
```

**Client Client** (`lib/supabase/client.ts`):

```typescript
// Para Client Components
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  )
}
```

**Admin Client** (`lib/supabase/admin.ts`):

```typescript
// Solo para operaciones administrativas
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!
  )
}
```

### 4. Capa de Datos (Base de Datos)

#### Supabase PostgreSQL

- **7 tablas principales** (ver [Database Schema](./03-database-schema.md))
- **Row Level Security (RLS)** habilitada en todas las tablas
- **Triggers** para mantener integridad (ej: first_user_admin)
- **Functions** para lógica compleja (ej: is_onboarding_complete)

#### Políticas de Seguridad (RLS)

Las reglas dependen de la tabla y del recurso. Las lecturas suelen estar
disponibles para usuarios autenticados; las escrituras requieren un rol con
permiso y, cuando corresponde, que el registro pertenezca al autor. Las
ediciones y eliminaciones propias pueden depender de `member_permissions`.
El módulo de inversiones concentra las mutaciones en RPCs `SECURITY DEFINER`,
que verifican el actor y la autorización antes de tocar sus tablas. Solo los
RPCs de entrada están disponibles para usuarios autenticados; las funciones
auxiliares permanecen privadas, y las llamadas anónimas no pueden ejecutar
ninguna mutación de inversiones.

El historial de una cartera combina `investment_movements` y transferencias de
`transactions`. Las transferencias comunes siguen el editor de transacciones;
las operaciones internas se corrigen con `correct_investment_movement`, que
actualiza en una sola transacción la fila histórica, las posiciones afectadas
y, si corresponde, el contrato dual o la otra mitad de un movimiento entre
carteras. El RPC exige el estado actual corregido de cada posición vinculada,
rechaza versiones desactualizadas y conserva el antes y la propuesta en
`investment_history_corrections`. Las solicitudes de integrantes pasan por
`pending_edits` y el administrador ejecuta el mismo RPC al aprobarlas.
`investment_movement_dependency_ids` recorre las operaciones posteriores
vinculadas mediante posiciones, swaps, movimientos entre carteras y contratos
duales. El RPC exige una propuesta revisada para cada una, comprueba sus
versiones y las actualiza junto con el movimiento elegido y los valores
actuales de todas las posiciones afectadas. Una dependencia omitida rechaza
todo el cambio.
La eliminación de un bloqueo o liquidación dual con un ciclo posterior exige
eliminar antes las operaciones posteriores desde sus propias filas; la
corrección no borra contratos posteriores en cascada.

## Flujos de Datos

### Flujo de Lectura (Optimista)

```text
1. Usuario visita /dashboard
2. Layout del dashboard (RSC) pre-fetch datos en servidor
3. Server Action llama a Supabase con auth context
4. RLS valida permisos
5. Datos retornados y rendereados en servidor
6. HTML enviado al cliente
7. Cliente hidrata componentes interactivos
8. SWR establece polling/revalidación
```

### Flujo de Escritura (Pesimista)

```text
1. Usuario llena formulario
2. Submit llama Server Action
3. Server Action valida datos (Zod)
4. Verifica autenticación
5. Llama Supabase con createClient()
6. RLS valida permisos de escritura
7. Insert/Update ejecutado
8. revalidatePath() invalida caché
9. UI se re-renderiza con datos frescos
10. Toast de confirmación al usuario
```

### Flujo de Autenticación

```text
1. Usuario envía credenciales
2. Server Action llama supabase.auth.signInWithPassword()
3. Supabase valida y genera JWT + refresh token
4. Tokens almacenados en cookies HTTP-only
5. Redirect a dashboard
6. Layout verifica sesión via supabase.auth.getUser()
7. Si válida, renderea dashboard
8. Si inválida, redirect a /auth/login
```

### Flujo de Alta

El registro es **sólo por invitación**, y la aplicación **no envía email**.

```text
Primer arranque (una sola vez por hogar)
1. No existe ningún perfil → / redirige a /auth/setup
2. Se crea el admin con admin.auth.admin.createUser({ email_confirm: true })
3. Sesión iniciada en el acto; sigue el asistente (hogar, zona horaria, cuentas)
4. Se escribe setup_completed → /auth/setup deja de ser pública

Alta por invitación (todas las demás)
1. Un admin genera un código de un solo uso; se guarda el SHA-256, nunca el texto
2. El código se entrega fuera de banda y se ingresa en /auth/sign-up
3. claimInvite hace UPDATE ... WHERE redeemed_at IS NULL — el canje ES la escritura
4. Se crea la cuenta ya confirmada y se inicia sesión; el rol sale de la invitación
5. Si la creación falla, el canje se libera en vez de gastarse
```

**Por qué no hay email.** La confirmación hacía dos trabajos: frenar altas no
solicitadas, y mostrar que quien se registra controla la dirección. El registro
por invitación elimina el primero por completo, y el segundo lo cubre que la
dirección la nombre un administrador. Consecuencias: no hace falta SMTP ni
configurar URLs en Supabase, y **no hay recuperación de contraseña** —
`changePassword` exige la actual, así que una olvidada la resetea un admin.

`/auth/callback` se conserva aunque hoy no lo alcance nada: es la ruta a la que
aterrizaría un flujo federado (`signInWithOAuth`) sin cambios.

## Patrones de Diseño

### Server Components Pattern

```typescript
// app/(dashboard)/page.tsx - Server Component
export default async function DashboardPage() {
  // Fetch directo en el servidor
  const transactions = await getTransactions()
  const balance = await getMonthlyTotals()
  
  return (
    <div>
      <OverviewCards data={balance} />
      <TransactionList transactions={transactions} />
    </div>
  )
}
```

### Client Component Pattern

```typescript
// components/transaction-form.tsx - Client Component
"use client"

import { createTransaction } from "@/lib/actions/transactions"

export function TransactionForm() {
  const [loading, setLoading] = useState(false)
  
  async function handleSubmit(formData: FormData) {
    setLoading(true)
    await createTransaction(formData)
    setLoading(false)
  }
  
  return <form action={handleSubmit}>...</form>
}
```

### SWR Pattern (Client-side caching)

```typescript
"use client"

import useSWR from "swr"

export function LiveExchangeRates() {
  const { data, error } = useSWR('/api/rates', fetcher, {
    refreshInterval: 60000, // Refresh cada minuto
    revalidateOnFocus: true
  })
  
  if (error) return <div>Error</div>
  if (!data) return <div>Loading...</div>
  
  return <div>{data.rate}</div>
}
```

### Formularios

Estado de React y un Server Action; sin librería de formularios. La validación
con Zod corre dentro del action, del lado del servidor. El ejemplo completo
está en la [Guía de desarrollo](./04-development-guide.md#formularios).

## Decisiones Arquitectónicas

### ¿Por qué Next.js 16?

- React Server Components para mejor performance
- App Router para routing moderno
- Server Actions para eliminar API routes
- Streaming SSR para UX mejorada
- Edge functions para baja latencia

### ¿Por qué Supabase?

- PostgreSQL completo (no solo NoSQL)
- RLS para seguridad a nivel de fila
- Autenticación built-in
- Real-time capabilities (futuro)
- Excelente DX con tipos generados

### ¿Por qué No Redux/Zustand?

- Server Components reducen necesidad de estado global
- SWR maneja caché y sincronización
- URL como source of truth
- React Context para estado UI local

### ¿Por qué shadcn/ui?

- Copy-paste en lugar de npm package (control total)
- Radix UI como primitiva (a11y)
- Tailwind para styling
- Customizable al 100%

## Seguridad

### Autenticación

- JWT tokens firmados por Supabase
- Cookies HTTP-only para prevenir XSS
- Refresh token rotation
- Email confirmation para nuevos usuarios

### Autorización

- RLS policies en cada tabla
- Verificación de roles en Server Actions
- Admin client solo para operaciones privilegiadas
- CORS configurado en Supabase

### Validación

- Zod schemas en cliente y servidor
- Sanitización de inputs
- Prepared statements (previene SQL injection)
- Rate limiting (futuro)

## Performance

### Optimizaciones Implementadas

- Server Components para inicial render
- SWR para caché inteligente
- Lazy loading de componentes pesados
- Image optimization con next/image
- Font optimization con next/font

### Métricas Objetivo

- **FCP**: < 1.5s
- **LCP**: < 2.5s
- **TTI**: < 3.5s
- **CLS**: < 0.1

## Escalabilidad

### Horizontal

- Vercel maneja auto-scaling
- Supabase soporta múltiples regiones
- Edge functions para baja latencia global

### Vertical

- PostgreSQL connection pooling
- RLS policies optimizadas con índices
- Paginación en queries grandes
- Caché estratégica con SWR

## Próximos Pasos

1. Revisar [Database Schema](./03-database-schema.md) para detalles de datos
2. Leer los módulos de `lib/actions/` para ver los Server Actions en uso
3. Leer [Development Guide](./04-development-guide.md) para convenciones

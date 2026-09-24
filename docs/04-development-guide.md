# Guía de Desarrollo

Esta guía establece las convenciones, patrones y mejores prácticas para desarrollar en Home Intelligence.

## Convenciones de Código

### Estructura de Archivos

```
feature/
├── page.tsx              # Route page (Server Component)
├── layout.tsx            # Layout (si necesario)
├── loading.tsx           # Loading UI
├── error.tsx             # Error boundary
└── components/
    ├── feature-list.tsx  # Client Component
    ├── feature-form.tsx  # Client Component
    └── feature-card.tsx  # Client Component
```

### Nombres de Archivos

```
// Components
transaction-form.tsx
user-profile-card.tsx

// Server Actions
transactions.ts
profiles.ts

// Types
types.ts
database.types.ts

// Utils
utils.ts
format-currency.ts
```

### Nombres de Variables y Funciones

```typescript
// Components: PascalCase
export function TransactionForm() {}
export function UserProfileCard() {}

// Functions: camelCase
export async function createTransaction() {}
export function formatCurrency() {}

// Constants: SCREAMING_SNAKE_CASE
const MAX_FILE_SIZE = 5 * 1024 * 1024
const DEFAULT_CURRENCY = 'ARS'

// Types: PascalCase
interface Transaction {}
type TransactionType = 'expense' | 'income'
```

## Patrones de Desarrollo

### Acciones pendientes en botones

`Button` muestra un indicador giratorio centrado, conserva el tamaño original del control y bloquea nuevas pulsaciones durante al menos 450 ms. Si `onClick` devuelve una promesa, espera a que termine; las acciones de formulario usan su estado pendiente. Si el componente ya guarda su propio estado de carga, pasalo con `pending={loading}` para cubrir también los formularios con `onSubmit`. `pendingLabel` ajusta el texto anunciado por el lector de pantalla, sin añadir texto visible al botón.

El indicador completa una vuelta cada 650 ms incluso con la preferencia de movimiento reducido: en este control, el giro comunica que la operación sigue en curso.

Las confirmaciones con `AlertDialogAction` mantienen el diálogo abierto durante la promesa y lo cierran al terminar. `ButtonFeedback` cubre los botones nativos y los controles de bibliotecas que no usan `Button`: muestra brevemente el mismo indicador y bloquea una segunda pulsación. Para una operación larga, devolvé la promesa o conectá su estado explícito; el indicador breve por sí solo no debe representar toda la espera.

### Server Components (Default)

```typescript
// app/(dashboard)/transacciones/page.tsx
import { getTransactions } from '@/lib/actions/transactions'
import { TransactionList } from '@/components/transacciones/transaction-list'

// No "use client" = Server Component
export default async function TransaccionesPage() {
  // Fetch directo en el servidor
  const transactions = await getTransactions()
  
  return (
    <div>
      <h1>Transacciones</h1>
      <TransactionList transactions={transactions} />
    </div>
  )
}

```

**Cuándo usar**:
- Fetching de datos inicial
- No necesita interactividad
- Acceso a backend resources
- SEO importante

### Client Components

```typescript
// components/transacciones/transaction-form.tsx
"use client"  // Marca como Client Component

import { useState } from 'react'
import { createTransaction } from '@/lib/actions/transactions'
import { useRouter } from 'next/navigation'
import { useToast } from '@/hooks/use-toast'

export function TransactionForm() {
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const { toast } = useToast()
  
  async function handleSubmit(formData: FormData) {
    setLoading(true)
    const result = await createTransaction(formData)
    
    if (result.success) {
      toast({ title: "Transacción creada" })
      router.refresh()  // Revalida Server Components
    } else {
      toast({ 
        title: "Error", 
        description: result.error,
        variant: "destructive" 
      })
    }
    
    setLoading(false)
  }
  
  return (
    <form action={handleSubmit}>
      {/* form fields */}
      <button disabled={loading}>
        {loading ? "Creando..." : "Crear"}
      </button>
    </form>
  )
}
```

**Cuándo usar**:
- Necesita hooks (useState, useEffect, etc.)
- Event handlers (onClick, onChange)
- Browser APIs
- Context consumers

### Server Actions Pattern

```typescript
// lib/actions/feature.ts
"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { z } from "zod"

// 1. Define schema de validación
const featureSchema = z.object({
  name: z.string().min(3),
  amount: z.number().positive(),
})

// 2. Define tipos
type FeatureInput = z.infer<typeof featureSchema>
type FeatureResult = { success: true; data: Feature } | { success: false; error: string }

// 3. Implementa Server Action
export async function createFeature(input: FeatureInput): Promise<FeatureResult> {
  try {
    // Validar input
    const validated = featureSchema.parse(input)
    
    // Obtener cliente autenticado
    const supabase = await createClient()
    
    // Verificar autenticación
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return { success: false, error: "No autenticado" }
    }
    
    // Verificar permisos (si necesario)
    const profile = await getCurrentProfile()
    if (profile?.role !== 'admin') {
      return { success: false, error: "No autorizado" }
    }
    
    // Ejecutar operación
    const { data, error } = await supabase
      .from('features')
      .insert({
        ...validated,
        created_by: user.id
      })
      .select()
      .single()
    
    // Manejar error
    if (error) {
      console.error('[v0] Create feature error:', error)
      return { success: false, error: error.message }
    }
    
    // Revalidar cache
    revalidatePath('/features')
    
    // Retornar éxito
    return { success: true, data }
    
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: "Datos inválidos" }
    }
    console.error('[v0] Unexpected error:', error)
    return { success: false, error: "Error inesperado" }
  }
}
```

### Formularios

No hay librería de formularios. Los componentes usan estado de React y llaman a
un Server Action; la validación con Zod vive del lado del servidor, dentro del
action, que es donde tiene que estar — un cliente puede saltearse cualquier
validación que corra sólo en el navegador.

```tsx
"use client"

export function FeatureForm() {
  const [pending, setPending] = useState(false)
  const { toast } = useToast()

  async function handleSubmit(formData: FormData) {
    setPending(true)
    const result = await createFeature(formData)   // Server Action
    setPending(false)

    // Inspeccionar el resultado: que la promesa resuelva no significa que haya salido bien.
    if (!result.success) {
      toast({ title: "No se pudo guardar", description: result.error, variant: "destructive" })
      return
    }
    router.refresh()
  }

  return <form action={handleSubmit}>{/* ... */}</form>
}
```

> Esta sección enseñaba React Hook Form hasta 0.31.1. La librería estaba en
> `package.json` y no la importaba ningún archivo; seguir el ejemplo fallaba en
> el `pnpm install`. El ejemplo además armaba una fecha con
> `new Date().toISOString().split('T')[0]`, justo lo que el
> [contrato de fechas](./14-date-handling-contract.md) prohíbe.

### Data Fetching con SWR

```typescript
"use client"

import useSWR from 'swr'

async function fetcher(url: string) {
  const res = await fetch(url)
  return res.json()
}

export function LiveRates() {
  const { data, error, mutate } = useSWR(
    '/api/exchange-rates',
    fetcher,
    {
      refreshInterval: 60000,        // Refresh cada minuto
      revalidateOnFocus: true,       // Revalidar al enfocar tab
      revalidateOnReconnect: true,   // Revalidar al reconectar
    }
  )
  
  if (error) return <div>Error loading rates</div>
  if (!data) return <div>Loading...</div>
  
  return (
    <div>
      <h2>Exchange Rates</h2>
      <button onClick={() => mutate()}>Refresh</button>
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </div>
  )
}
```

## Gestión de Estado

### Estado del Servidor (Preferido)

```typescript
// En Server Components: fetch directo
const data = await getTransactions()

// En Client Components: SWR
const { data } = useSWR('/api/transactions', fetcher)

// Mutaciones: Server Actions
await createTransaction(formData)
```

### Estado

```typescript
// UI local: useState, y casi siempre alcanza.
const [isOpen, setIsOpen] = useState(false)

// Datos del servidor en un Client Component: SWR.
const { data, isLoading } = useSWR("/api/cotizaciones", fetcher)

// Filtros: la URL es la fuente de verdad, no el estado del componente.
const params = useSearchParams()

// Preferencias transversales (zona horaria, tema, formato de hora): los
// contextos que ya existen en components/providers/.
const timezone = useTimezone()
```

> **No hay Redux ni Zustand, y es deliberado.** Un ejemplo en esta guía
> recomendaba Zustand hasta 0.31.1, contradiciendo la decisión que el propio
> proyecto tomó. Los datos iniciales llegan por Server Components; lo que hace
> falta refrescar en el cliente va por SWR.

## Styling con Tailwind

### Principios

1. **Mobile-first**: Diseña para móvil, luego desktop
2. **Utility classes**: Usa Tailwind directamente
3. **Component variants**: usa cva para variantes
4. **Semantic tokens**: Usa design tokens de globals.css

### Ejemplos

```typescript
// ✅ BIEN: Mobile-first responsive
<div className="
  p-4               // mobile: padding 1rem
  md:p-6            // tablet: padding 1.5rem
  lg:p-8            // desktop: padding 2rem
  
  grid 
  grid-cols-1       // mobile: 1 column
  md:grid-cols-2    // tablet: 2 columns
  lg:grid-cols-3    // desktop: 3 columns
  
  gap-4             // consistent gap
">

// ✅ BIEN: Usando semantic tokens
<Card className="bg-card text-card-foreground border-border">
  <h2 className="text-foreground">Title</h2>
  <p className="text-muted-foreground">Description</p>
</Card>

// ❌ EVITAR: Valores hard-coded
<div className="bg-[#1a1a1a] text-[14px]">

// ✅ MEJOR: Usar scale de Tailwind
<div className="bg-background text-sm">
```

### Component Variants

```typescript
import { cva } from "class-variance-authority"

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-md font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-input bg-background hover:bg-accent",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export function Button({ variant, size, className, ...props }) {
  return (
    <button 
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}
```

## Testing (Futuro)

### Setup de Testing

```bash
pnpm add -D vitest @testing-library/react @testing-library/jest-dom
```

### Unit Tests

```typescript
// lib/utils.test.ts
import { describe, it, expect } from 'vitest'
import { formatCurrency } from './utils'

describe('formatCurrency', () => {
  it('formats ARS correctly', () => {
    expect(formatCurrency(1234.56, 'ARS')).toBe('$1.234,56')
  })
  
  it('formats USD correctly', () => {
    expect(formatCurrency(1234.56, 'USD')).toBe('US$1,234.56')
  })
})
```

### Integration Tests

```typescript
// components/transaction-form.test.tsx
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TransactionForm } from './transaction-form'

describe('TransactionForm', () => {
  it('submits form with valid data', async () => {
    const user = userEvent.setup()
    render(<TransactionForm />)
    
    await user.type(screen.getByLabelText('Amount'), '100')
    await user.type(screen.getByLabelText('Description'), 'Test')
    await user.click(screen.getByRole('button', { name: /submit/i }))
    
    await waitFor(() => {
      expect(screen.getByText('Success')).toBeInTheDocument()
    })
  })
})
```

## Performance

### Optimizaciones Implementadas

1. **Code Splitting**: Automático con Next.js
2. **Image Optimization**: `next/image` para todas las imágenes
3. **Font Optimization**: `next/font` para fuentes
4. **Route Prefetching**: Automático con `<Link>`
5. **Server Components**: Reduce bundle size

### Best Practices

```typescript
// ✅ BIEN: Lazy load de componentes pesados
import dynamic from 'next/dynamic'

const HeavyChart = dynamic(() => import('./heavy-chart'), {
  loading: () => <div>Loading chart...</div>,
  ssr: false,  // No SSR si usa window/document
})

// ✅ BIEN: Memoize cálculos costosos
import { useMemo } from 'react'

function ExpensiveComponent({ data }) {
  const processedData = useMemo(() => {
    return expensiveCalculation(data)
  }, [data])
  
  return <Chart data={processedData} />
}

// ✅ BIEN: Evitar re-renders innecesarios
import { memo } from 'react'

export const ListItem = memo(function ListItem({ item }) {
  return <div>{item.name}</div>
})

// ✅ BIEN: Usar keys estables en listas
{items.map(item => (
  <ListItem key={item.id} item={item} />  // ✅ id estable
  // ❌ key={index} - evitar si el orden cambia
))}
```

## Seguridad

### Checklist de Seguridad

Antes de cada PR:

- [ ] Validación de inputs en servidor (Zod)
- [ ] Verificación de autenticación en Server Actions
- [ ] Verificación de autorización (roles)
- [ ] No exponer secrets en cliente
- [ ] Sanitización de outputs (XSS)
- [ ] RLS policies activas
- [ ] HTTP-only cookies
- [ ] HTTPS en producción

### Ejemplos

```typescript
// ✅ BIEN: Validación en servidor
export async function updateProfile(input: ProfileInput) {
  const validated = profileSchema.parse(input)  // Throw si inválido
  // ...
}

// ✅ BIEN: Verificar auth
export async function deleteUser(userId: string) {
  const profile = await getCurrentProfile()
  
  if (!profile) {
    return { error: "No autenticado" }
  }
  
  if (profile.role !== 'admin') {
    return { error: "No autorizado" }
  }
  
  // ...
}

// ✅ BIEN: Usar admin client solo cuando necesario
const adminClient = createAdminClient()
await adminClient.auth.admin.deleteUser(userId)  // OK

const supabase = await createClient()
await supabase.from('profiles').delete()  // Mejor, usa RLS
```

## Migraciones y Defaults de Settings

### Cuentas especiales y montos multi-moneda

- `savings` representa ahorro líquido y vive en `/cuentas`; impacta el balance
  por defecto y no admite activos.
- `investment` representa efectivo desplegable más posiciones y vive en
  `/activos`; queda fuera del balance por defecto.
- Las categorías internas pueden restringir origen y destino mediante
  `links_to_account_type` y `links_to_destination_account_type`.
- Los formularios financieros deben reutilizar
  `components/financial/multi-currency-amounts.tsx`. El último campo editado es
  la fuente, los overrides quedan fijados y la UI muestra la tasa efectiva.
- Los despliegues usan la moneda nativa de la cartera y deben validarse en
  PostgreSQL bajo bloqueo de fila para impedir sobreasignación concurrente.

### Principios

- Todo setting nuevo debe tener un `default` explícito en UI y lógica de lectura.
- Las migraciones deben ser aditivas (sin romper claves existentes).
- En cambios de semántica, mantener backward compatibility en lectura y normalizar al guardar.
- Si se agrega botón de restaurar defaults, mostrar feedback inmediato y persistir todos los campos del bloque.

### Claves de Proyecciones (actuales)

Configuración global (tabla `settings`, admin-only vía `upsertGlobalSetting`/`getGlobalSetting`).
Un único modelo aplica a ingresos y gastos: Ahorro estimado y Gasto estimado son
dos vistas de la misma proyección, no configuraciones independientes.

- `projection_model`: `prorated_current` | `actual_to_date` | `last_month` (default `prorated_current`)
- `projection_sensitivity`: `conservative` | `normal` | `aggressive` (default `normal`)
- `projection_include_transfers`: `true` | `false` (default `true`)
- `projection_include_scheduled_expenses`: `true` | `false` (default `true`) — gasto proyectado usa como piso lo ya ocurrido más lo programado en Bola de Cristal, sin sumarlo al valor estadístico

### Checklist de migración de settings

- [ ] Definir clave + tipo esperado + default.
- [ ] Aplicar fallback seguro en lectura (server).
- [ ] Exponer valor inicial consistente en formulario (client).
- [ ] Incluir clave en flujo de "Restaurar defaults".
- [ ] Documentar cambio en notas de release.

## Proceso de Release

Al publicar una nueva versión, actualizar **únicamente** `lib/changelog.ts`:

1. Incrementar `APP_VERSION` (semver)
2. Agregar entrada al **inicio** del array `CHANGELOG` con la fecha real de publicación
3. Documentar todos los cambios significativos con el tipo correcto (`new` / `improved` / `fixed` / `removed`)

El sidebar y la página pública `/about` se actualizan automáticamente. Ver `docs/11-release-notes.md` para el proceso completo y checklist.

## Git Workflow

### Branch Strategy

```
main                    # Production
  └─ feature/xyz       # Feature branches
  └─ fix/bug-123       # Bugfix branches
  └─ docs/update       # Documentation
```

### Commit Messages

```bash
# Formato: <type>: <description>

# Types:
feat: Add transaction import feature
fix: Fix exchange rate calculation
docs: Update API documentation
style: Format transaction list
refactor: Simplify auth logic
test: Add transaction tests
chore: Update dependencies

# Ejemplos:
git commit -m "feat: add CSV import for transactions"
git commit -m "fix: correct USD conversion in dashboard"
git commit -m "docs: update database schema documentation"
```

### Pull Request Process

`develop` es la branch por defecto y donde aterriza el trabajo; `main` es la
branch de release. Las previews de Vercel salen de `develop`, y tanto el deploy
productivo del hogar como el proyecto de demo siguen `main`, así que nada llega
a ninguno de los dos hasta que se publica una versión.

1. Crea branch desde `develop`
2. Desarrolla feature
3. Commit con mensajes descriptivos
4. Push y abre PR **contra `develop`**
5. Descripción clara del cambio
6. Wait for review
7. Address feedback
8. Merge cuando approved

Para publicar, `develop` se mergea a `main`.

Si algo llega a `main` sin pasar por `develop` — un hotfix, o un merge directo
puntual — se backportea mergeando `main` de vuelta a `develop` en el momento. Si
no, `develop` queda sin un commit que `main` ya tiene, y el próximo release lo
revierte sin que nadie lo note.

## Debugging

### Console Logs

```typescript
// Usar prefijo [v0] para logs temporales
console.log('[v0] User data:', user)
console.error('[v0] Error in createTransaction:', error)

// Remover antes de commit
// Buscar con: grep -r "\[v0\]" .
```

### React DevTools

1. Instala extensión de browser
2. Usa Components tab para inspeccionar props/state
3. Usa Profiler para performance

### Supabase Logs

1. Ve a Dashboard > Logs > Postgres Logs
2. Filter por nivel de error
3. Busca queries específicas

## Code Review Checklist

Antes de aprobar PR:

- [ ] Código sigue convenciones del proyecto
- [ ] No hay console.logs de debug
- [ ] Types correctos (no `any`)
- [ ] Tests pasan (cuando existan)
- [ ] Documentación actualizada si es necesario
- [ ] No rompe funcionalidad existente
- [ ] Performance es aceptable
- [ ] Seguridad verificada
- [ ] UI/UX es consistente

## Recursos

- [Next.js Docs](https://nextjs.org/docs)
- [React Docs](https://react.dev)
- [Supabase Docs](https://supabase.com/docs)
- [Tailwind Docs](https://tailwindcss.com/docs)
- [shadcn/ui](https://ui.shadcn.com)

---

**Última actualización**: Febrero 2026

## Capturas de pantalla

Las capturas de `docs/images/` se generan con un script, no a mano: se pudren en
cuanto la interfaz se mueve, y regenerarlas tiene que ser un comando o no pasa.

```bash
npx playwright install chromium   # una sola vez
pnpm dev                          # en otra terminal
pnpm screenshots
```

Recorre las pantallas principales en dos tamaños (1440×960 y 390×844) y en tema
claro y oscuro, con locale `es-AR` y la zona horaria de Buenos Aires fijos para
que las tandas sean comparables entre sí. Desactiva el modo privacidad antes del
primer pintado — si no, sale todo borroso.

Acepta `--theme`, `--viewport`, `--only`, `--url`, `--email`, `--password` y
`--scale`; por ejemplo `pnpm screenshots --only=dashboard,activos --theme=dark`.
El `--scale` es el device pixel ratio y viene en 1: a 1440 de ancho ya alcanza
para un README, y el 2 cuadruplica los bytes que quedan en el historial de git
en cada regeneración. Para impresión o zoom, `--scale=2`.

`docs/images/` no guarda las 44 capturas que produce una corrida completa, sino
las que el README usa. El resto se regenera con el mismo comando cuando hagan
falta; que `git status` las muestre como sin seguimiento es lo esperado.

> En imágenes de CI o sandboxes que ya traen Chromium con otro número de build,
> `PLAYWRIGHT_CHROMIUM_EXECUTABLE` apunta el script a ese binario en vez de al
> que administra Playwright.

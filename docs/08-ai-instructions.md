# Instrucciones para Agentes de IA

Esta guía está diseñada específicamente para agentes de IA (como Claude, GPT-4, etc.) que trabajen en el proyecto Home Intelligence fuera de v0.app.

## Principios Fundamentales

Cuando trabajes en Home Intelligence, **siempre**:

1. **Lee antes de escribir**: Usa herramientas de lectura (read, grep, glob) para entender el contexto completo antes de hacer cambios
2. **Busca patrones existentes**: No reinventes la rueda, busca implementaciones similares en el codebase
3. **Mantén la consistencia**: Sigue las convenciones establecidas en estilo, estructura y patrones
4. **Valida tipos**: Usa TypeScript estrictamente, nunca `any` sin justificación
5. **Preserva seguridad**: No elimines validaciones, RLS policies o checks de autenticación

## Reglas Críticas para Agentes de IA

### 🎯 Regla de Impacto Mínimo

**Los cambios deben ser lo más concisos y con el menor impacto posible.**

- ✅ Edita solo los archivos estrictamente necesarios
- ✅ Haz cambios quirúrgicos y precisos
- ✅ Reutiliza código existente antes de crear nuevo
- ❌ No refactorices código no relacionado con la tarea
- ❌ No cambies patrones establecidos sin justificación
- ❌ No agregues dependencias innecesarias

**Si el scope de los cambios es grande o cambia durante la implementación:**

1. **PAUSA la implementación**
2. **Crea un plan detallado** usando EnterPlanMode
3. **Valida el plan con el desarrollador** antes de continuar
4. **Documenta las razones** del cambio de scope

### 📋 Regla de Planificación Robusta

**Al planear features grandes, tener en cuenta toda la arquitectura.**

Antes de implementar features complejas:

```
1. ANÁLISIS COMPLETO
   - Lee TODA la documentación relevante
   - Identifica TODOS los componentes afectados
   - Mapea dependencias entre módulos
   - Verifica implicaciones de seguridad (RLS, Auth)

2. PLAN DETALLADO
   - Lista todos los archivos a modificar/crear
   - Especifica cambios en base de datos (migraciones SQL)
   - Documenta flujos de datos
   - Identifica posibles breaking changes

3. VALIDACIÓN CON DESARROLLADOR
   - Presenta el plan completo antes de escribir código
   - Espera aprobación explícita
   - Ajusta según feedback

4. IMPLEMENTACIÓN INCREMENTAL
   - Divide en pasos pequeños y testeables
   - Valida cada paso antes de continuar
   - Mantén funcionalidad existente intacta
```

**Ejemplo de cuando planificar:**

```
✅ Requiere plan:
- Agregar nuevo módulo (ej: presupuestos)
- Cambiar estructura de base de datos
- Modificar sistema de autenticación
- Refactorizar arquitectura existente
- Agregar integraciones externas

❌ No requiere plan (hazlo directamente):
- Fix de bug específico
- Ajuste de estilos UI
- Agregar validación a un campo
- Actualizar texto/traducciones
- Agregar un componente simple
```

### 📚 Regla de Documentación Sincronizada

**Siempre mantener alineada la documentación y centralizarla en docs/**

Cada cambio significativo debe actualizarse en documentación:

```
Cambio en código → Actualiza docs/

Ejemplos:
- Nueva tabla en DB → Actualiza 03-database-schema.md
- Nuevo Server Action → Actualiza 05-api-reference.md
- Nuevo componente UI → Actualiza 07-components-guide.md
- Cambio en arquitectura → Actualiza 02-architecture.md
- Decisión técnica importante → Actualiza 09-project-context.md
- Solución a problema común → Actualiza 10-troubleshooting.md
```

**Documentación debe estar:**
- ✅ En español (idioma del equipo)
- ✅ Con ejemplos de código reales
- ✅ Con explicaciones del "por qué", no solo del "qué"
- ✅ Actualizada con cada cambio relevante
- ✅ Centralizada en `/docs` (no dispersa en comentarios)

### 🔍 Checklist Pre-Implementación

Antes de escribir CUALQUIER código, responde:

- [ ] ¿Entiendo completamente qué problema estoy resolviendo?
- [ ] ¿Leí toda la documentación relevante?
- [ ] ¿Busqué si ya existe una solución similar?
- [ ] ¿Identifiqué TODOS los archivos que debo cambiar?
- [ ] ¿El cambio es lo más pequeño posible?
- [ ] ¿Necesito crear un plan formal? (>3 archivos o cambio en DB)
- [ ] ¿Sé qué documentación debo actualizar después?
- [ ] ¿Verifiqué implicaciones de seguridad?

## Contexto del Proyecto

### ¿Qué es Home Intelligence?

Home Intelligence es una **aplicación de finanzas familiares para el mercado argentino** con soporte multi-moneda (ARS, USD Oficial, USD Crypto) que ayuda a familias a:
- Rastrear gastos e ingresos
- Gestionar suscripciones
- Seguir activos e inversiones
- Monitorear tipos de cambio
- Generar reportes financieros

### Stack Tecnológico

```
Frontend: Next.js 16 + React 19 + TypeScript
Styling: Tailwind CSS v4 + shadcn/ui
Backend: Supabase (PostgreSQL + Auth)
Deployment: Vercel
Data Fetching: SWR
Forms: React Hook Form + Zod
```

## Estructura del Proyecto

```
/app                   # Next.js App Router
  /(dashboard)        # Rutas protegidas
  /auth               # Login, sign-up
  
/components           # React components
  /ui                # shadcn base components
  /dashboard         # Dashboard components
  /[feature]         # Feature-specific components
  
/lib                  # Business logic
  /actions           # Server actions
  /supabase          # Supabase clients
  types.ts           # TypeScript types
  utils.ts           # Utilities
  
/hooks                # Custom hooks
/scripts              # SQL migrations
/docs                 # Esta documentación
```

## Flujo de Trabajo Recomendado

### 1. Comprender la Tarea

```
Antes de hacer cambios:
1. Lee la descripción completa de la tarea
2. Identifica qué partes del sistema se ven afectadas
3. Busca código relacionado existente
4. Revisa la documentación relevante
```

### 2. Explorar el Código

```bash
# Buscar implementaciones similares
grep -r "similar_feature" .

# Encontrar componentes
find components -name "*related*"

# Buscar tipos
grep -r "interface Similar" lib/types.ts

# Ver historial (si tienes acceso)
git log --grep="related feature"
```

### 3. Planificar Cambios

```
Antes de escribir código:
1. Identifica TODOS los archivos que necesitas cambiar
2. Verifica dependencias entre componentes
3. Considera implicaciones de seguridad (RLS, auth)
4. Planifica tests si es necesario
```

### 4. Implementar

```
Al escribir código:
1. Sigue patrones existentes
2. Usa tipos estrictos
3. Valida inputs
4. Maneja errores apropiadamente
5. Agrega comentarios donde sea necesario
```

### 5. Verificar

```
Después de cambios:
1. Revisa que no rompiste tipos
2. Verifica que RLS policies siguen funcionando
3. Confirma que no hay console.logs olvidados
4. Asegura que los cambios son consistentes
```

## Patrones Comunes

### Server Action Pattern

```typescript
// lib/actions/feature.ts
"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"

export async function createFeature(data: FeatureInput) {
  // 1. Get authenticated client
  const supabase = await createClient()
  
  // 2. Get current user
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "No autenticado" }
  }
  
  // 3. Validate data (Zod)
  const validated = featureSchema.parse(data)
  
  // 4. Execute query
  const { data: result, error } = await supabase
    .from("table")
    .insert({ ...validated, created_by: user.id })
    .select()
    .single()
  
  // 5. Handle errors
  if (error) {
    return { success: false, error: error.message }
  }
  
  // 6. Revalidate cache
  revalidatePath("/feature")
  
  // 7. Return result
  return { success: true, data: result }
}
```

### Client Component Pattern

```typescript
// components/feature/feature-form.tsx
"use client"

import { useState } from "react"
import { createFeature } from "@/lib/actions/feature"
import { useToast } from "@/hooks/use-toast"
import { useRouter } from "next/navigation"

export function FeatureForm() {
  const { toast } = useToast()
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  
  async function handleSubmit(formData: FormData) {
    setLoading(true)
    
    const result = await createFeature({
      name: formData.get("name") as string,
      // ... more fields
    })
    
    if (result.success) {
      toast({
        title: "Éxito",
        description: "Creado correctamente"
      })
      router.refresh()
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
    </form>
  )
}
```

### Server Component Pattern

```typescript
// app/(dashboard)/feature/page.tsx
import { getFeatures } from "@/lib/actions/feature"
import { FeatureList } from "@/components/feature/feature-list"

export default async function FeaturePage() {
  // Data fetching en servidor
  const features = await getFeatures()
  
  return (
    <div>
      <h1>Features</h1>
      <FeatureList features={features} />
    </div>
  )
}
```

## Decisiones de Diseño Importantes

### ¿Cuándo usar Server vs Client Components?

**Server Component (por defecto):**
- Fetching de datos
- Acceso a backend/DB
- No necesita interactividad

**Client Component ("use client"):**
- Necesita hooks (useState, useEffect)
- Event handlers (onClick, onChange)
- Usa browser APIs
- Necesita context

### ¿Cuándo usar Server Actions vs API Routes?

**Usa Server Actions** (recomendado):
- CRUD operations
- Form submissions
- Llamadas desde componentes

**Usa API Routes** (solo si necesitas):
- Webhooks externos
- Custom HTTP methods
- Streaming responses

### ¿Cuándo usar SWR vs Server Components?

**Server Components**:
- Datos en primera carga
- SEO important
- No necesita revalidación frecuente

**SWR**:
- Datos que cambian frecuentemente
- Polling/real-time
- User-specific data con caché

## Seguridad - Checklist

Antes de hacer commit, verifica:

- [ ] ¿Usas el cliente correcto? (server vs admin)
- [ ] ¿Validas inputs en servidor?
- [ ] ¿Verificas autenticación en Server Actions?
- [ ] ¿No expones service_role_key en cliente?
- [ ] ¿RLS policies están activas?
- [ ] ¿Manejas errores sin exponer detalles sensibles?
- [ ] ¿No hay SQL injection risks? (usa query builder)
- [ ] ¿Cookies son HTTP-only?

## Common Pitfalls (Errores Comunes)

### 1. Olvidar revalidatePath

```typescript
// ❌ MAL
export async function updateData() {
  await supabase.from("table").update(data)
  return { success: true }
}

// ✅ BIEN
export async function updateData() {
  await supabase.from("table").update(data)
  revalidatePath("/page")  // Invalida caché
  return { success: true }
}
```

### 2. Usar admin client en lugar de server client

```typescript
// ❌ MAL - Usa admin para operaciones normales
const adminClient = createAdminClient()
await adminClient.from("table").select()

// ✅ BIEN - Admin solo para auth.admin operations
const supabase = await createClient()
await supabase.from("table").select()
```

### 3. No validar autenticación

```typescript
// ❌ MAL
export async function deleteData(id: string) {
  const supabase = await createClient()
  await supabase.from("table").delete().eq("id", id)
}

// ✅ BIEN
export async function deleteData(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    return { success: false, error: "No autenticado" }
  }
  
  // Verificar permisos adicionales si es necesario
  const profile = await getCurrentProfile()
  if (profile?.role !== "admin") {
    return { success: false, error: "No autorizado" }
  }
  
  await supabase.from("table").delete().eq("id", id)
}
```

### 4. No manejar errores de Supabase

```typescript
// ❌ MAL
const { data } = await supabase.from("table").select()
return data

// ✅ BIEN
const { data, error } = await supabase.from("table").select()
if (error) {
  console.error("Error:", error)
  return { success: false, error: error.message }
}
return { success: true, data }
```

### 5. Usar alert() en lugar de toast

```typescript
// ❌ MAL
if (error) {
  alert("Error: " + error)
}

// ✅ BIEN
const { toast } = useToast()
if (error) {
  toast({
    title: "Error",
    description: error,
    variant: "destructive"
  })
}
```

## Testing (Cuando implementemos)

```typescript
// Estructura de test esperada
import { describe, it, expect } from "vitest"
import { createFeature } from "./actions"

describe("createFeature", () => {
  it("should create feature when authenticated", async () => {
    // Arrange
    const mockData = { name: "Test" }
    
    // Act
    const result = await createFeature(mockData)
    
    // Assert
    expect(result.success).toBe(true)
  })
  
  it("should fail when not authenticated", async () => {
    // Test unauthorized access
  })
})
```

## Debugging Tips

### Console Logs

Usa un prefijo consistente para logs temporales:

```typescript
console.log("[v0] Variable value:", value)
console.error("[v0] Error in function:", error)
```

Esto facilita encontrar y remover logs antes de commit.

### Supabase Errors

```typescript
// Ver error completo
console.error("Supabase error:", error.message, error.code, error.details)

// Common errors:
// - 23505: Unique constraint violation
// - 23503: Foreign key constraint violation
// - 42501: RLS policy violation
// - 42P01: Table doesn't exist
```

### Auth Issues

```typescript
// Verificar sesión
const { data: { session } } = await supabase.auth.getSession()
console.log("[v0] Session:", session)

// Verificar usuario
const { data: { user } } = await supabase.auth.getUser()
console.log("[v0] User:", user)

// Verificar profile
const profile = await getCurrentProfile()
console.log("[v0] Profile:", profile)
```

## Convenciones de Código

### Nombres

```typescript
// Components: PascalCase
export function TransactionForm() {}

// Functions: camelCase
export async function createTransaction() {}

// Types: PascalCase
export interface Transaction {}

// Constants: SCREAMING_SNAKE_CASE
const MAX_TRANSACTIONS = 100

// Files: kebab-case
// transaction-form.tsx
// exchange-rates.ts
```

### Imports

```typescript
// Orden de imports:
// 1. React
import { useState } from "react"

// 2. Next.js
import { useRouter } from "next/navigation"

// 3. Third-party
import { z } from "zod"

// 4. Components
import { Button } from "@/components/ui/button"

// 5. Actions/Utils
import { createTransaction } from "@/lib/actions/transactions"

// 6. Types
import type { Transaction } from "@/lib/types"
```

### Comments

```typescript
// Comments en español (el equipo es hispanohablante)

// ✅ BIEN
// Validar que el monto sea positivo
if (amount <= 0) {
  return { error: "El monto debe ser positivo" }
}

// ❌ EVITAR comentarios obvios
// Set loading to true
setLoading(true)

// ✅ BUENOS comentarios explican "por qué"
// Usamos service_role porque necesitamos bypassear RLS
// para auto-confirmar el primer usuario admin
const adminClient = createAdminClient()
```

## Recursos Útiles

### Documentación Externa

- [Next.js 16 Docs](https://nextjs.org/docs)
- [React 19 Docs](https://react.dev)
- [Supabase Docs](https://supabase.com/docs)
- [shadcn/ui](https://ui.shadcn.com)
- [Tailwind CSS v4](https://tailwindcss.com/docs)

### Documentación Interna

- [Architecture](./02-architecture.md) - Entender el diseño
- [Database Schema](./03-database-schema.md) - Estructura de DB
- [API Reference](./05-api-reference.md) - Server Actions disponibles
- [Components Guide](./07-components-guide.md) - Componentes UI

## Checklist para Pull Requests

Antes de enviar un PR:

- [ ] Código sigue convenciones del proyecto
- [ ] No hay console.logs de debug
- [ ] Types están correctos (no hay `any`)
- [ ] Server Actions validan autenticación
- [ ] Errores se manejan apropiadamente
- [ ] Toast en lugar de alert()
- [ ] revalidatePath() donde corresponde
- [ ] No rompí tests existentes (cuando los haya)
- [ ] Documentación actualizada si es necesario
- [ ] Commit messages son descriptivos

## Preguntas Frecuentes

### ¿Puedo usar `any` en TypeScript?

Solo en casos muy específicos y documentados. Preferir `unknown` si realmente no sabes el tipo.

### ¿Cuándo usar `redirect()` vs `router.push()`?

- `redirect()`: En Server Actions/Components (server-side)
- `router.push()`: En Client Components (client-side)

### ¿Cómo saber si un archivo es Server o Client Component?

- Tiene `"use client"` → Client Component
- No tiene directiva → Server Component (por defecto en App Router)

### ¿Puedo llamar Server Actions desde Server Components?

No. Server Actions se llaman desde:
- Client Components
- Forms con action attribute
- Otros Server Actions

### ¿Cómo testear localmente sin romper producción?

1. Usa una base de datos de desarrollo en Supabase
2. Variables de entorno en `.env.local`
3. Branch separado en Git
4. Preview deployments en Vercel

## Conclusión

Como agente de IA trabajando en Home Intelligence:

1. **Tómate tu tiempo** para entender el contexto
2. **Busca patrones** existentes antes de crear nuevos
3. **Mantén consistencia** con el código existente
4. **Prioriza seguridad** siempre
5. **Documenta decisiones** complejas

Si tienes dudas, consulta la documentación o pregunta al equipo.

---

**Última actualización**: Febrero 2026

# Troubleshooting Guide

Soluciones a problemas comunes en Home Intelligence.

## Problemas de Instalación

### Error: "Module not found"

**Síntomas**: 
```
Error: Cannot find module '@/components/ui/button'
```

**Solución**:
```bash
# Limpiar cache e reinstalar
rm -rf node_modules
rm -rf .next
pnpm install
pnpm dev
```

### Error: "Port 3000 already in use"

**Síntomas**:
```
Error: Port 3000 is already in use
```

**Solución**:
```bash
# Opción 1: Usar otro puerto
PORT=3001 pnpm dev

# Opción 2: Matar proceso en puerto 3000
lsof -ti:3000 | xargs kill
```

## Problemas de Base de Datos

### Error: "relation does not exist"

**Síntomas**:
```
PostgresError: relation "public.transactions" does not exist
```

**Solución**:
1. Ejecuta los scripts SQL en orden desde `/scripts/`
2. Verifica que estás conectado a la base de datos correcta
3. Reinicia el servidor de desarrollo

```bash
# Con Supabase CLI
supabase db reset
```

### Error: "RLS policy violation"

**Síntomas**:
```
Error: new row violates row-level security policy
```

**Solución**:
1. Verifica que el usuario está autenticado
2. Chequea que las RLS policies existen:

```sql
-- Ver policies de una tabla
SELECT * FROM pg_policies WHERE tablename = 'transactions';
```

3. Verifica que la tabla tiene RLS habilitado:

```sql
-- Ver estado de RLS
SELECT schemaname, tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public';
```

### Error: "Foreign key constraint"

**Síntomas**:
```
ERROR: insert or update on table "transactions" violates foreign key constraint
```

**Solución**:
1. Verifica que la referencia existe (ej: category_id válido)
2. Ejecuta `016_fix_created_by_fk.sql` si es problema con created_by
3. Chequea integridad referencial:

```sql
-- Ver FKs de una tabla
SELECT
    tc.table_name, 
    kcu.column_name, 
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name 
FROM information_schema.table_constraints AS tc 
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_name='transactions';
```

## Problemas del Entorno Local (Supabase CLI)

### Error: "invalid JWT: signing method HS256 is invalid" al registrar el primer usuario

**Síntomas:**
```
Signup error: invalid JWT: unable to parse or verify signature,
token signature is invalid: signing method HS256 is invalid
```

**Causa:** Las versiones recientes del Supabase CLI auto-generan un par de claves EC P-256 y configuran GoTrue con `GOTRUE_JWT_KEYS`. Una vez que JWKS está activo, GoTrue rechaza los JWTs HS256 del output estándar de `supabase status`. Tanto los JWTs HS256 como las claves opacas `sb_publishable_`/`sb_secret_` son inválidos para uso directo con `supabase-js`.

**Solución:** Generar JWTs firmados con ES256 usando la clave EC privada del contenedor GoTrue.

```bash
# 1. Obtener la clave EC actual del contenedor
DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" \
  docker exec supabase_auth_home-intelligence env | grep GOTRUE_JWT_KEYS
```

El output será algo como:
```
GOTRUE_JWT_KEYS=[{"kty":"EC","kid":"<kid>","alg":"ES256","d":"<private>","crv":"P-256","x":"<x>","y":"<y>",...}]
```

```bash
# 2. Si los valores d/x/y/kid cambiaron, actualizarlos en scripts/gen-local-jwt.mjs

# 3. Generar los JWTs
node scripts/gen-local-jwt.mjs

# 4. Pegar el output en .env.local y reiniciar el dev server
```

> **Para AI agents:** Los valores del JWK en `scripts/gen-local-jwt.mjs` son específicos de cada instancia del stack. Si `supabase db reset` fue ejecutado y la clave cambió, el agente debe leer el JWK del contenedor con el comando del paso 1, actualizar el script, y regenerar los tokens.

---

### Los datos locales se borran al aplicar migraciones

**Síntomas:** Después de correr un comando de Supabase, todos los datos (usuarios, transacciones, etc.) desaparecen.

**Causa:** `supabase db reset` borra la base de datos entera y re-aplica todas las migraciones desde cero. Es el comportamiento esperado.

**Solución:** Para aplicar migraciones nuevas **sin borrar datos**, usar:
```bash
DOCKER_HOST="unix:///Users/<you>/.colima/default/docker.sock" supabase migration up
```

Reservar `supabase db reset` solo para cuando se necesita un estado completamente limpio (e.g., para testear el proceso de setup desde cero).

---

### Error: "first user not promoted to admin" / primer usuario no recibe rol admin

**Síntomas:** El primer usuario registrado termina con rol `member` en lugar de `admin`.

**Causa:** La función `is_onboarding_complete()` encontró el perfil del sistema ("Usuario Eliminado", `is_system = true`) y creyó que ya había usuarios reales, por lo que no activó el flujo de primer usuario.

**Solución:** Verificar que la migración 039 fue aplicada:
```bash
DOCKER_HOST="..." supabase migration up
```
La migración 039 corrige `is_onboarding_complete()` para excluir perfiles con `is_system = true`.

---

## Problemas de Autenticación

### Error: "User not authenticated"

**Síntomas**:
- Redirect loop a `/auth/login`
- `getCurrentUser()` retorna null

**Solución**:
1. Limpia cookies:

```javascript
// En browser console
document.cookie.split(";").forEach(c => {
  document.cookie = c.replace(/^ +/, "")
    .replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
});
```

2. Verifica variables de entorno:

```bash
# .env.local
NEXT_PUBLIC_SUPABASE_URL=tu_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=tu_key
```

3. Reinicia servidor después de cambiar .env

### Error: "Email confirmation required"

**Síntomas**:
Usuario registrado pero no puede ingresar.

**Solución**:
1. Para primer usuario: Debería auto-confirmarse
2. Para otros usuarios: Revisar bandeja de entrada/spam
3. Confirmar manualmente desde Supabase Dashboard:
   - Ve a Authentication > Users
   - Find user
   - Click "..." > Confirm email

### Error: "Invalid login credentials"

**Síntomas**:
Credenciales correctas pero login falla.

**Solución**:
1. Verifica email confirmado (ver arriba)
2. Resetea password:

```typescript
// En Supabase Dashboard SQL Editor
UPDATE auth.users
SET email_confirmed_at = NOW()
WHERE email = 'usuario@ejemplo.com';
```

3. O usa password reset flow desde la app

## Problemas de Supabase

### Error: "Supabase client error"

**Síntomas**:
```
Error: Supabase URL and Key are required
```

**Solución**:
1. Crea `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=eyJxxx...
SUPABASE_SECRET_KEY=eyJxxx...
```

2. Obtén credenciales de Supabase Dashboard:
   - Settings > API
   - Copia Project URL y keys

3. Reinicia dev server

### Error: "Connection timeout"

**Síntomas**:
Queries a Supabase timeout.

**Solución**:
1. Verifica conectividad:

```bash
curl https://tu-proyecto.supabase.co/rest/v1/
```

2. Chequea status de Supabase: https://status.supabase.com
3. Verifica IP allowlist si está configurada

### Error: "Too many requests"

**Síntomas**:
```
Error: Rate limit exceeded
```

**Solución**:
1. Implementa caching con SWR
2. Reduce frecuencia de polling
3. Upgrade plan de Supabase si es necesario
4. Usa connection pooling

## Problemas de Build

### Error: "Type error" al compilar

**Síntomas**:
```
Type error: Property 'x' does not exist on type 'Y'
```

**Solución**:
1. Verifica imports correctos
2. Regenera tipos de Supabase:

```bash
npx supabase gen types typescript --project-id tu-proyecto-id > lib/database.types.ts
```

3. Chequea tsconfig.json paths:

```json
{
  "compilerOptions": {
    "paths": {
      "@/*": ["./*"]
    }
  }
}
```

### Error: "Module parse failed"

**Síntomas**:
```
Module parse failed: Unexpected token
```

**Solución**:
1. Verifica que archivos .tsx tienen extensión correcta
2. Chequea next.config.mjs:

```javascript
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
}
export default nextConfig
```

3. Limpia build cache:

```bash
rm -rf .next
pnpm dev
```

## Problemas de UI

### Componentes shadcn/ui no funcionan

**Síntomas**:
Componentes no se muestran o tienen errores.

**Solución**:
1. Verifica que instalaste el componente:

```bash
npx shadcn@latest add button
```

2. Chequea imports:

```typescript
// ✅ Correcto
import { Button } from "@/components/ui/button"

// ❌ Incorrecto
import { Button } from "shadcn-ui"
```

3. Verifica globals.css importado en layout.tsx

### Tailwind styles no aplican

**Síntomas**:
Clases de Tailwind no tienen efecto.

**Solución**:
1. Verifica tailwind.config.js:

```javascript
export default {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
}
```

2. Importa globals.css en root layout:

```typescript
import '@/app/globals.css'
```

3. Reinicia dev server

### Dark mode no funciona

**Síntomas**:
Theme toggle no cambia apariencia.

**Solución**:
1. Verifica ThemeProvider en layout:

```typescript
import { ThemeProvider } from 'next-themes'

export default function RootLayout({ children }) {
  return (
    <html suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system">
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
```

2. Chequea CSS variables en globals.css

## Problemas de Performance

### App lenta en desarrollo

**Síntomas**:
Dev server responde lento.

**Solución**:
1. Usa modo Turbopack (experimental):

```bash
pnpm dev --turbo
```

2. Limita archivos watched:

```javascript
// next.config.mjs
export default {
  webpack: (config) => {
    config.watchOptions = {
      ignored: /node_modules/,
    }
    return config
  }
}
```

3. Reduce componentes en hot reload path

### Queries lentas

**Síntomas**:
Dashboard tarda mucho en cargar.

**Solución**:
1. Agrega índices en DB:

```sql
CREATE INDEX idx_transactions_date ON transactions(transaction_date DESC);
```

2. Usa SELECT específico, no `*`:

```typescript
// ❌ Lento
const { data } = await supabase.from('transactions').select('*')

// ✅ Rápido
const { data } = await supabase.from('transactions')
  .select('id, amount, description')
```

3. Implementa paginación:

```typescript
const { data } = await supabase
  .from('transactions')
  .select()
  .range(0, 9)  // Solo primeros 10
```

## Problemas de Deployment

### Vercel build falla

**Síntomas**:
```
Error: Build failed
```

**Solución**:
1. Chequea environment variables en Vercel
2. Verifica build local:

```bash
pnpm build
```

3. Revisa logs en Vercel Dashboard

### Environment variables no disponibles

**Síntomas**:
Variables undefined en producción.

**Solución**:
1. Agrega en Vercel Dashboard:
   - Settings > Environment Variables
2. Redeploy:

```bash
vercel --prod
```

3. Verifica nombres exactos (case-sensitive)

## Problemas Específicos de Home Intelligence

### Cotizaciones no actualizan

**Síntomas**:
Exchange rates no sync desde API.

**Solución**:
1. Verifica API key si usas API externa
2. Chequea logs de sync en Supabase:

```sql
SELECT * FROM exchange_rates 
WHERE source = 'api' 
ORDER BY created_at DESC LIMIT 10;
```

3. Ejecuta sync manual desde UI

### Importación CSV falla

**Síntomas**:
Archivo CSV no procesa correctamente.

**Solución**:
1. Verifica formato CSV:
   - UTF-8 encoding
   - Separadores correctos (,)
   - Headers esperados

2. Chequea errores en console
3. Valida formato con archivo ejemplo

### Balance incorrecto

**Síntomas**:
Números no cuadran en dashboard.

**Solución**:
1. Verifica conversiones de moneda:

```sql
-- Chequear transacciones con montos en 0
SELECT * FROM transactions 
WHERE amount_ars = 0 AND amount_usd_oficial = 0;
```

2. Recalcula totales:

```sql
-- Ver totales por mes
SELECT 
  month, year,
  SUM(amount_ars) FILTER (WHERE transaction_type = 'income') as income,
  SUM(amount_ars) FILTER (WHERE transaction_type = 'expense') as expenses
FROM transactions
GROUP BY month, year
ORDER BY year DESC, month DESC;
```

## Getting Help

Si ninguna solución funciona:

1. **Busca en Issues de GitHub** - Alguien puede haber tenido el mismo problema
2. **Revisa documentación** - Consulta otras secciones de `/docs`
3. **Habilita debug mode** - Agrega console.logs para tracing
4. **Crea un Issue** - Con pasos para reproducir el error
5. **Contacta al equipo** - En Discord/Slack del proyecto

## Tips de Debug

### Habilitar Verbose Logging

```typescript
// Temporal para debugging
console.log('[v0] Variable:', value)
console.log('[v0] Supabase response:', { data, error })
```

### Inspeccionar Network

1. Abre DevTools > Network
2. Filtra por "fetch/xhr"
3. Inspecciona request/response de Supabase

### Verificar Auth State

```typescript
// En cualquier Client Component
const supabase = createClient()
const { data } = await supabase.auth.getSession()
console.log('Session:', data)
```

### Revisar PostgreSQL Logs

En Supabase Dashboard:
- Logs > Postgres Logs
- Filter by error level
- Busca tu query específica

---

**Última actualización**: Febrero 2026

Si encontraste y solucionaste un problema nuevo, por favor actualiza esta guía.

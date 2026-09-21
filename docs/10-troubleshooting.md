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

> **Actualización (CLI v2.116.0):** esto ya **no** ocurre en las versiones actuales. El stack
> local arranca con `GOTRUE_JWT_VALIDMETHODS=HS256,RS256,ES256`, así que tanto los JWTs HS256
> como las claves opacas `sb_publishable_` / `sb_secret_` de `supabase status -o env` funcionan
> directamente. Verificado contra REST y Auth en los dos niveles de privilegio (anon y
> service_role). Usá esas claves y saltate esta sección.

**Síntomas:**
```
Signup error: invalid JWT: unable to parse or verify signature,
token signature is invalid: signing method HS256 is invalid
```

**Causa:** una versión del CLI que quita `HS256` de `GOTRUE_JWT_VALIDMETHODS`. Con JWKS activo
y HS256 fuera de la lista, GoTrue rechaza los JWTs del output estándar de `supabase status`.

**Solución:** generar JWTs firmados con ES256 con la clave EC privada de GoTrue:

```bash
node scripts/gen-local-jwt.mjs
```

El script imprime las dos variables con los nombres correctos
(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY`) listas para pegar en
`.env.local`. Reiniciá el dev server después.

> **Nombres de variables — el error más común:** el código lee
> `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY`, **no** `ANON_KEY` /
> `SERVICE_ROLE_KEY` como en la documentación de Supabase. Si usás los nombres de Supabase, el
> cliente se construye con `undefined` y falla de forma confusa en runtime.
> Ver `lib/supabase/{client,server,admin,proxy}.ts`.

**Si el script falla:** el JWK hardcodeado dejó de coincidir con el del contenedor. Leé el
valor vivo y actualizá `scripts/gen-local-jwt.mjs`:

```bash
DOCKER_HOST="unix:///run/user/$(id -u)/podman/podman.sock" \
  podman exec supabase_auth_home-intelligence env | grep GOTRUE_JWT_KEYS
```

> **Para AI agents:** el JWK del script coincidió byte a byte con el del contenedor en stacks
> recreados desde cero, o sea que la clave es determinística y no cambia con `supabase db reset`.
> No la actualices por reflejo: comprobá primero que realmente difiera.

---

### Error: "statfs /.../supabase/snippets: no such file or directory" (Podman)

**Síntomas:** `supabase start` aplica las 94 migraciones, después falla y hace rollback:

```
Stopping containers...
{"_tag":"Error","error":{"code":"LegacyContainerCreateError","message":
"failed to create docker container: Error: statfs /.../supabase/snippets: no such file or directory"}}
```

**Causa:** Docker crea automáticamente el directorio de origen de un bind mount si no existe.
Podman no: falla con `statfs`. El CLI monta varios directorios bajo `supabase/` que el repo no
versiona (Git no trackea directorios vacíos).

**Solución:** crearlos una vez antes de levantar el stack.

```bash
mkdir -p supabase/{snippets,functions,schemas}
```

Son directorios vacíos: Git los ignora, así que no ensucian el worktree.

---

### Error 500 en `/auth/v1/admin/users` — "converting NULL to string is unsupported"

**Síntomas:** los endpoints admin de GoTrue devuelven 500. En los logs del contenedor `auth`:

```
unable to fetch records: sql: Scan error on column index 3, name "confirmation_token":
converting NULL to string is unsupported
```

**Causa:** la migración `20230101000038_deleted_user_placeholder.sql` inserta el usuario de
sistema ("Usuario Eliminado") directamente por SQL, dejando las columnas de token en `NULL`.
GoTrue las mapea a strings no-nullables de Go, así que cualquier query que escanee esa fila
explota. No es un problema de Podman ni del entorno local: la migración se aplica en todos lados.

**Solución:** ya está arreglado por la migración `20260907000001_fix_auth_user_null_tokens.sql`,
que coerciona esas columnas a `''`. Corre automáticamente después de la 038, así que un
`supabase db reset` queda sano solo. Si tenés un stack que todavía no la aplicó:

```bash
supabase migration up
```

Si necesitás repararlo a mano (por ejemplo en un entorno donde no podés correr migraciones):

```bash
podman exec -i supabase_db_home-intelligence psql -U postgres -d postgres <<'SQL'
update auth.users set
  confirmation_token         = coalesce(confirmation_token, ''),
  recovery_token             = coalesce(recovery_token, ''),
  email_change               = coalesce(email_change, ''),
  email_change_token_new     = coalesce(email_change_token_new, ''),
  email_change_token_current = coalesce(email_change_token_current, ''),
  phone_change               = coalesce(phone_change, ''),
  phone_change_token         = coalesce(phone_change_token, ''),
  reauthentication_token     = coalesce(reauthentication_token, '')
where id = '00000000-0000-0000-0000-000000000001';
SQL
```

> **Por qué una migración y no un `DEFAULT`:** `auth` es esquema gestionado por Supabase y sus
> columnas las manejan las migraciones de GoTrue, así que alterarlas es frágil. La migración sólo
> hace un `update` idempotente. `phone` y `email` quedan fuera a propósito: son nullable
> legítimamente y `users_phone_key` es un índice único **no parcial**, así que poner `''` en varias
> filas chocaría. Los índices de tokens sí son parciales (`where col !~ '^[0-9 ]*$'`), que excluye
> `''`.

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

> **Esto ya no debería pasar.** La aplicación no envía email: las cuentas se
> crean con `email_confirm: true` a través del cliente admin, tanto en el
> registro por invitación como en la configuración inicial. Si aparece, es una
> cuenta anterior a ese cambio, o alguien creó el usuario a mano desde el
> dashboard de Supabase sin confirmarlo.

**Solución**:
Confirmar a mano desde el dashboard de Supabase — *Authentication > Users*, el
menú `...` de la fila, *Confirm email* — o por SQL:

```sql
UPDATE auth.users
SET email_confirmed_at = NOW()
WHERE email = 'usuario@ejemplo.com';
```

### Error: "Invalid login credentials"

**Síntomas**:
Credenciales correctas pero login falla.

**Solución**:
1. Verifica que la cuenta esté confirmada (ver arriba)
2. Si la contraseña se olvidó, **no hay recuperación por email**: la resetea un
   administrador desde *Administración → Usuarios*, que genera una temporal y la
   muestra una sola vez para entregarla en mano. `changePassword` exige la
   contraseña actual, así que no sirve para este caso.
3. Si quien olvidó la contraseña es el único administrador, no hay camino desde
   la aplicación: hay que cambiarla desde el dashboard de Supabase. Tener un
   segundo admin evita el problema entero.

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

# Troubleshooting

Errores concretos de este proyecto y cómo salir de ellos. Lo que estaba acá y
no era de este proyecto — "module not found", "port 3000 already in use",
estilos de Tailwind que no aplican, tips genéricos de debug — se quitó en
0.31.1: eran respuestas que cualquier buscador da mejor, y enterraban las siete
que no. Dos entradas más se fueron por haber dejado de ser ciertas: la
confirmación por email, que la aplicación ya no manda, y la importación CSV,
que ya no existe.

Para levantar el entorno local desde cero, [Inicio rápido](./01-getting-started.md).

## Entorno local (Supabase CLI)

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

### Error: "Remote migration versions not found in local migrations directory"

`supabase db push` falla y lista versiones que no existen en `supabase/migrations/`:

```
Remote migration versions not found in local migrations directory.

Make sure your local git repo is up-to-date. If the error persists, try repairing
the migration history table:
supabase migration repair --status reverted 20260708165043 20260708180422 ...
```

**No corras el `migration repair` que sugiere el CLI, ni `supabase db pull`.** Primero
verificá a qué proyecto está apuntando el CLI:

```bash
cat supabase/.temp/project-ref
```

La causa habitual es que el repositorio quedó vinculado al proyecto equivocado — por
ejemplo porque se corrió `supabase link` para otro proyecto desde este directorio. Ese
archivo está ignorado (vía `supabase/.gitignore`), así que no viaja con el repositorio y
puede quedar apuntando a cualquier lado sin que se note.

Si es eso, las versiones "desconocidas" son la historia legítima del **otro** proyecto,
y los dos comandos que sugiere el CLI son destructivos:

- `migration repair --status reverted ...` **borra esas filas** de
  `supabase_migrations.schema_migrations`. Si son toda la historia del otro proyecto,
  ese repositorio queda sin historia mientras su esquema sigue aplicado, y su próximo
  `db push` intenta reaplicar todo sobre tablas que ya existen.
- `supabase db pull` sobrescribe `supabase/migrations/` de este repositorio con el
  esquema del otro proyecto.

La solución es volver a vincular:

```bash
supabase link --project-ref <ref-del-proyecto-correcto>
supabase migration list    # solo lectura: confirma la comparación lado a lado
supabase db push
```

`supabase migration list` conviene correrlo siempre antes de empujar: muestra Local y
Remote en columnas, así que un desajuste se ve sin escribir nada.

> El rechazo es la salvaguarda funcionando, no un bug. `db push` se niega justamente
> porque no reconoce la historia remota. Si el proyecto vinculado es el equivocado y el
> comando siguiera adelante, aplicaría las migraciones de esta aplicación sobre la base
> de datos de otra.

## La aplicación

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

## Si no está acá

- El esquema, las políticas RLS y los triggers: [Esquema de base de datos](./03-database-schema.md).
- Reglas de fecha y zona horaria: [Contrato de fechas](./14-date-handling-contract.md).
- Un error de RLS casi siempre significa que la consulta corrió con el cliente
  equivocado. `lib/supabase/server.ts` respeta RLS y es el que se usa por
  defecto; `admin.ts` la saltea y es sólo para operaciones administrativas.

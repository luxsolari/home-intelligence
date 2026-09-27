# Home Intelligence

Aplicación de finanzas familiares para Argentina: cuentas, transacciones,
balances, suscripciones y carteras en ARS y USD. Está construida con Next.js 16,
React 19, TypeScript y Supabase.

**[Probar la demo](https://home-intelligence-demo.vercel.app)** ·
[Ver cambios publicados](https://home-intelligence-demo.vercel.app/about)

La demo usa un hogar inventado y se restablece cada hora. Entrá con
`bruno@ejemplo.com` (miembro que puede operar sobre sus registros) o
`clara@ejemplo.com` (sólo lectura); la clave para ambos es `demo-1234`.

## Ejecutar localmente

Necesitás Node 20.9+, pnpm, Supabase CLI y Docker Desktop, Colima o Podman.
Con Colima, exportá `DOCKER_HOST="unix://$HOME/.colima/default/docker.sock"`.
Con Podman rootless, creá `supabase/{snippets,functions,schemas}` y exportá
`DOCKER_HOST="unix:///run/user/$(id -u)/podman/podman.sock"`.

```sh
pnpm install
supabase start
cp .env.example .env.local
supabase status -o env
```

En `.env.local`, usá la URL local y copiá las dos claves mostradas por
`supabase status -o env` con estos nombres del proyecto:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY>
SUPABASE_SECRET_KEY=<SERVICE_ROLE_KEY>
```

Después ejecutá `pnpm dev`. En una base nueva, `/auth/setup` crea la primera
cuenta administradora. Si querés datos ficticios, `pnpm seed:demo` los agrega
a la base **local**; el script rechaza un destino remoto salvo que se lo
solicite expresamente. `supabase start` aplica las migraciones en una base
nueva: no hace falta borrar datos con `supabase db reset`.

## Recorrer el código

```mermaid
flowchart TB
    browser["Navegador"] --> proxy["proxy.ts · sesión"]
    proxy --> route["app/ · ruta y layout"]
    route --> ui["features/área/ui · pantalla y clics"]
    ui --> operations["features/área/ o app/api/ · operaciones del servidor"]
    route --> operations
    operations --> client["lib/supabase/ · acceso a datos"]
    client --> db["Supabase · RLS, RPC y tablas"]
    operations -.-> rules["Reglas de la función + lib/ compartida"]
```

Al abrir una página, `app/` comprueba el acceso y carga datos en el servidor.
`features/` reúne por función sus controles, operaciones y pruebas; cada ruta
importa su función. `components/` y `lib/` guardan piezas compartidas, incluida
la interfaz básica y los clientes Supabase. Las carpetas no otorgan permisos:
las acciones y las políticas RLS siguen aplicándolos. Por ejemplo,
`/activos` entra por `app/(dashboard)/activos/page.tsx`, usa la interfaz de
`features/investments/ui/` y sus operaciones en `features/investments/actions/`.
`supabase/migrations/` define la base para instalaciones nuevas; `scripts/`
contiene herramientas de desarrollo y demo.

### Flujo entre módulos

Cada ruta usa sólo la rama que necesita. `people` y `settings` dan identidad y
contexto; las flechas continuas muestran datos o llamadas entre funciones.
Las punteadas llegan a `requests` sólo cuando un cambio necesita aprobación.

```mermaid
flowchart TB
    people["people<br/>identidad"] --> settings["settings<br/>zona, alcance y permisos de edición"]
    settings --> accounts["accounts<br/>cuentas"]
    settings --> subscriptions["subscriptions<br/>renovaciones"]
    settings --> market["market<br/>cotizaciones"]
    settings --> investments["investments<br/>carteras"]

    accounts --> transactions["transactions<br/>movimientos"]
    accounts --> balances["balances<br/>cierres"]
    transactions --> balances
    accounts --> projections["projections<br/>futuro"]
    transactions --> projections
    market --> investments
    market --> subscriptions
    investments -->|correcciones| transactions

    accounts -.-> requests["requests<br/>aprobaciones"]
    transactions -.-> requests
    subscriptions -.-> requests
    investments -.-> requests

    accounts --> dashboard["dashboard<br/>resumen"]
    transactions --> dashboard
    projections --> dashboard
    subscriptions --> dashboard
    market --> dashboard
    investments --> dashboard
    requests --> dashboard
```

`dashboard` consulta varias funciones para resumirlas. `balances` y
`projections` son vistas derivadas; cada operación del servidor llega a
Supabase por `lib/supabase/` y conserva sus controles de acceso.

`pnpm typecheck` comprueba TypeScript; `pnpm lint` ejecuta ESLint y el
contrato de fechas; `pnpm test` ejecuta Vitest; `pnpm build` compila la app.
Los nombres y el propósito de las variables están en [`.env.example`](.env.example).
El historial público de versiones se ve en `/about`.

## Contribuir

Las ramas de trabajo salen de `develop`; `main` publica el hogar y la demo.
Los PR apuntan a `develop` y requieren revisión. Los commits usan Conventional
Commits. Consultá [AGENTS.md](AGENTS.md) para las invariantes de seguridad,
permisos, dinero y fechas antes de cambiar esos flujos.

Licencia MIT: [LICENSE](LICENSE).

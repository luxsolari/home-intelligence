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

### De la pantalla a los datos

```mermaid
flowchart TB
    browser["Navegador"] --> proxy["proxy.ts<br/>renueva la sesión"]
    proxy --> route["app/<br/>elige la ruta y comprueba el acceso"]
    route --> ui["features/<br/>pantallas y formularios"]
    route --> operations["features/ o app/api/<br/>consultas y cambios"]
    ui --> operations
    operations --> client["lib/supabase/<br/>cliente de base de datos"]
    client --> database["Supabase<br/>tablas, RLS y RPC"]
```

Una página carga sus datos en `app/`; un formulario envía los cambios a la
operación de su área en `features/`. `lib/supabase/` conecta esas operaciones
con la base. Por ejemplo, `/activos` entra por
`app/(dashboard)/activos/page.tsx` y sigue en `features/investments/`.

### Cómo se conectan las áreas

```mermaid
flowchart TB
    access["Personas y Configuración<br/>perfil, zona horaria y permisos"]
    ledger["Cuentas y Transacciones<br/>cuentas y movimientos"]
    recurring["Suscripciones<br/>costos y vencimientos"]
    market["Cotizaciones<br/>tipos de cambio y precios"]
    assets["Activos<br/>carteras y posiciones"]
    balances["Balances<br/>resultados por período"]
    projections["Proyecciones<br/>movimientos previstos"]
    requests["Solicitudes<br/>ediciones y bajas pendientes"]
    admin["Administración<br/>aprueba o rechaza"]
    dashboard["Resumen<br/>lecturas de varias áreas"]

    access --> ledger
    access --> recurring
    access --> market
    market --> assets
    ledger --> balances
    ledger --> projections
    ledger --> dashboard
    recurring --> dashboard
    market --> dashboard
    assets --> dashboard
    projections --> dashboard
    ledger -.-> requests
    recurring -.-> requests
    assets -.-> requests
    requests --> admin
```

Las flechas continuas muestran qué área usa datos o contexto de otra; las
punteadas muestran cambios que pueden requerir aprobación. `Resumen` combina
lecturas, mientras que `Balances` tiene su propia pantalla. Este mapa reúne
relaciones entre áreas, no los pasos de una única acción. `/about` muestra el
historial de versiones y queda fuera del flujo financiero.

### Qué hace cada área

- **Personas y Configuración:** `features/people` gestiona el acceso;
  `features/settings` guarda preferencias y permisos de edición.
- **Cuentas y Transacciones:** `features/accounts` describe dónde está el dinero;
  `features/transactions` registra ingresos, gastos y transferencias.
  `features/balances` muestra los resultados por período y
  `features/projections` los movimientos previstos.
- **Cotizaciones y Activos:** `features/market` obtiene precios y tipos de cambio;
  `features/investments` los usa para mostrar carteras y posiciones.
- **Suscripciones:** `features/subscriptions` registra pagos periódicos y
  vencimientos.
- **Solicitudes:** `features/requests` lleva los cambios que necesitan
  aprobación.
- **Resumen:** `features/dashboard` reúne datos de las áreas anteriores.

Las páginas de Administración usan Personas, Configuración y Solicitudes;
`/about` muestra el historial de versiones. `components/` y `lib/` contienen
piezas compartidas; `supabase/migrations/` define la base para instalaciones
nuevas.

`pnpm typecheck` comprueba TypeScript; `pnpm lint` ejecuta ESLint y el
contrato de fechas; `pnpm test` ejecuta Vitest; `pnpm build` compila la app.
Los nombres y el propósito de las variables están en [`.env.example`](.env.example).
El historial público de versiones se ve en `/about`.

## Contribuir

Las ramas de trabajo salen de `develop`; `main` se reserva para releases.
Los PR apuntan a `develop` y requieren revisión. Los commits usan Conventional
Commits. Consultá [AGENTS.md](AGENTS.md) para las invariantes de seguridad,
permisos, dinero y fechas antes de cambiar esos flujos.

Licencia MIT: [LICENSE](LICENSE).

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
    route --> ui["components/ · pantalla y clics"]
    ui --> operations["lib/actions/ o app/api/ · servidor"]
    route --> operations
    operations --> client["lib/supabase/ · acceso a datos"]
    client --> db["Supabase · RLS, RPC y tablas"]
    operations -.-> rules["lib/ · reglas puras"]
```

Al abrir una página, `app/` comprueba el acceso y carga datos en el servidor.
Después, los controles de `components/` envían las interacciones a acciones o
endpoints del servidor. `components/ui/` contiene los controles visuales
compartidos; `supabase/migrations/` define la base para instalaciones nuevas;
`scripts/` contiene las herramientas necesarias para desarrollo y demo.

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

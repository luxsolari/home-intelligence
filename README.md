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
    browser["Abrís una página o hacés clic"] --> proxy["Se renueva la sesión si venció<br/>proxy.ts"]
    proxy --> page["La app abre la página y revisa tu acceso<br/>app/"]
    page --> screen["Ves datos o completás un formulario<br/>features/*/ui"]
    page --> work["El servidor consulta o guarda datos<br/>features/ o app/api/"]
    screen --> work
    work --> database["La base decide qué podés ver o cambiar<br/>Supabase"]
```

La segunda línea de cada caja indica dónde encontrar ese código. `app/`
carga datos al abrir una página; al guardar un formulario, la operación de
esa área procesa el cambio. `lib/supabase/` conecta esas operaciones con la
base. Por ejemplo, `/activos` entra por
`app/(dashboard)/activos/page.tsx` y sigue en `features/investments/`.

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

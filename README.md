# Home Intelligence

A family finance app for Argentina, covering accounts, transactions,
balances, subscriptions, and portfolios in ARS and USD. Built with Next.js 16,
React 19, TypeScript, and Supabase.

**[Try the demo](https://home-intelligence-demo.vercel.app)** ·
[View published changes](https://home-intelligence-demo.vercel.app/about)

The demo uses a fictional household and resets every hour. Sign in as
`bruno@ejemplo.com` (member, can work with his own records) or
`clara@ejemplo.com` (read-only viewer). Both use `demo-1234`.

## Run locally

You need Node 20.9+, pnpm, Supabase CLI, and Docker Desktop, Colima, or Podman.
For Colima, export `DOCKER_HOST="unix://$HOME/.colima/default/docker.sock"`.
For rootless Podman, create `supabase/{snippets,functions,schemas}` and export
`DOCKER_HOST="unix:///run/user/$(id -u)/podman/podman.sock"`.

```sh
pnpm install
supabase start
cp .env.example .env.local
supabase status -o env
```

In `.env.local`, use the local URL and copy the two keys from
`supabase status -o env` under this project's variable names:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY>
SUPABASE_SECRET_KEY=<SERVICE_ROLE_KEY>
```

Then run `pnpm dev`. On a new database, `/auth/setup` creates the first
administrator. For fictional data, `pnpm seed:demo` seeds the **local**
database; the script refuses a remote target unless explicitly requested.
`supabase start` applies migrations on first start, so there is no reason
to erase local data with `supabase db reset`.

## Explore the code

### From screen to database

```mermaid
flowchart TB
    browser["Browser"] --> proxy["proxy.ts<br/>refreshes the session"]
    proxy --> route["app/<br/>resolves the route and checks access"]
    route --> ui["features/<br/>screens and forms"]
    route --> operations["features/ or app/api/<br/>reads and mutations"]
    ui --> operations
    operations --> client["lib/supabase/<br/>database client"]
    client --> database["Supabase<br/>tables, RLS, and RPCs"]
```

A page loads its initial data in `app/`; a form sends changes to its
feature's server operation. `lib/supabase/` connects those operations to
the database. For example, `/activos` enters through
`app/(dashboard)/activos/page.tsx` and uses `features/investments/`.

### How the areas connect

```mermaid
flowchart TB
    access["Personas y Configuración"]
    ledger["Cuentas y Transacciones"]
    recurring["Suscripciones"]
    market["Cotizaciones"]
    assets["Activos"]
    balances["Balances"]
    projections["Proyecciones"]
    requests["Solicitudes"]
    admin["Administración"]
    dashboard["Resumen"]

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

Solid arrows show data or context used by another area. Dotted arrows show
changes sent to `Solicitudes` for review in `Administración`. `Resumen`
combines reads from several areas; `Balances` is its own view. `/about`
shows release history and is outside the financial flow.

### What each area does

- **Identity and Configuración:** `features/people` manages access;
  `features/settings` stores preferences and edit permissions.
- **Cuentas and Transacciones:** `features/accounts` defines where money sits;
  `features/transactions` records income, expenses, and transfers.
  `features/balances` shows period results, and `features/projections`
  shows planned movements.
- **Cotizaciones and Activos:** `features/market` fetches rates and prices;
  `features/investments` uses them to value portfolios and positions.
- **Suscripciones:** `features/subscriptions` tracks recurring costs and
  renewal dates.
- **Solicitudes:** `features/requests` holds changes requiring approval.
- **Resumen:** `features/dashboard` combines data from the other areas.

Administración pages use identity, settings, and requests. `components/`
and `lib/` hold shared code; `supabase/migrations/` defines the database for
new installations.

`pnpm typecheck` checks TypeScript; `pnpm lint` runs ESLint and the date
contract; `pnpm test` runs Vitest; `pnpm build` builds the app. Variable
names and purposes are in [`.env.example`](.env.example). Published
release notes are in `/about`.

## Contribute

Work branches start from `develop`; `main` is reserved for releases. PRs
target `develop` and require review. Commits use Conventional Commits.
Write code comments and developer docs in English; keep app copy and the
in-app changelog in Rioplatense Spanish.
Read [AGENTS.md](AGENTS.md) for security, permission, money, and date
invariants before changing those flows.

MIT license: [LICENSE](LICENSE).

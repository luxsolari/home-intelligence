# Guía de Inicio Rápido

Esta guía te ayudará a configurar el proyecto Home Intelligence en tu máquina local.

## Prerequisitos

Antes de comenzar, asegúrate de tener instalado:

- **Node.js** 18.x o superior
- **pnpm** (recomendado) o npm
- **Git**
- **Docker**
  - macOS: [Colima](https://github.com/abiosoft/colima) (recomendado) o Docker Desktop
  - Windows: [Docker Desktop](https://www.docker.com/products/docker-desktop/) con backend WSL2
  - Linux: Docker Engine, o [Podman](https://podman.io/) rootless (ver más abajo)
- **Supabase CLI**
  - macOS: `brew install supabase/tap/supabase`
  - Windows / Linux: ver [Supabase CLI install docs](https://supabase.com/docs/guides/local-development/cli/getting-started)
- Cuenta en **Vercel** (opcional, para deployment)

## Instalación

### 1. Clonar el Repositorio

```bash
git clone https://github.com/luxsolari/home-intelligence.git
cd home-intelligence
```

### 2. Instalar Dependencias

```bash
pnpm install
# o
npm install
```

### 3. Iniciar la Base de Datos Local

El proyecto usa el Supabase CLI con un stack local (Docker).

#### macOS con Colima

```bash
# 1. Asegúrate de que Colima esté corriendo
colima start

# 2. Inicia el stack local de Supabase
DOCKER_HOST="unix:///Users/<tu-usuario>/.colima/default/docker.sock" supabase start

# 3. Aplica todas las migraciones (crea el esquema completo)
DOCKER_HOST="unix:///Users/<tu-usuario>/.colima/default/docker.sock" supabase db reset

# 4. Muestra las credenciales locales
DOCKER_HOST="unix:///Users/<tu-usuario>/.colima/default/docker.sock" supabase status
```

#### Linux con Podman (rootless)

Podman expone una API compatible con Docker por socket; el CLI de Supabase habla con ella
igual que con Docker.

```bash
# 1. Habilitá el socket compatible con Docker (una sola vez, sin sudo)
systemctl --user enable --now podman.socket

# 2. Creá los directorios que el CLI monta y el repo no versiona.
#    Docker los crea solo; Podman falla con "statfs ... no such file or directory".
mkdir -p supabase/{snippets,functions,schemas}

# 3. Apuntá el CLI al socket de Podman (agregalo a tu ~/.bashrc para no repetirlo)
export DOCKER_HOST="unix:///run/user/$(id -u)/podman/podman.sock"

# 4. Levantá el stack — las migraciones se aplican solas en el primer arranque
supabase start

# 5. Credenciales locales
supabase status -o env
```

> `supabase start` aplica todas las migraciones automáticamente la primera vez. No hace falta
> `supabase db reset` en una instalación nueva — y conviene evitarlo, porque borra los datos.

#### Windows y macOS con Docker Desktop

Docker Desktop expone el socket automáticamente — no se necesita el prefijo `DOCKER_HOST`:

```bash
# 1. Abre Docker Desktop y espera a que esté corriendo

# 2. Inicia el stack local de Supabase
supabase start

# 3. Aplica todas las migraciones
supabase db reset

# 4. Muestra las credenciales locales
supabase status
```

> **Windows — recomendación**: usá WSL2 con la integración de Docker Desktop habilitada. Instalá el Supabase CLI dentro de WSL2 y corré todos los comandos desde ahí. Los comandos son idénticos a Linux.

### 4. Configurar Variables de Entorno

Crea `.env.local` en la raíz del proyecto con los valores que muestra `supabase status -o env`:

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<Publishable key de supabase status>
SUPABASE_SECRET_KEY=<Secret key de supabase status>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

> `.env.local` está en el `.gitignore` — nunca se commitea. Cada máquina lo crea manualmente.

> **Cuidado con los nombres de las variables:** el código lee
> `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY` — **no** `ANON_KEY` /
> `SERVICE_ROLE_KEY`, que son los nombres que usa la documentación de Supabase. Si te
> equivocás, el cliente se construye con `undefined` y el error en runtime no apunta a la
> causa. Ver `lib/supabase/{client,server,admin,proxy}.ts`.
>
> Los valores `sb_publishable_…` / `sb_secret_…` de `supabase status -o env` sirven tal cual.

### 5. Iniciar el Servidor de Desarrollo

```bash
pnpm dev
# o
npm run dev
```

La aplicación estará disponible en [http://localhost:3000](http://localhost:3000)

## Primer Uso

### Crear la Cuenta de Administrador

1. Ve a [http://localhost:3000/auth/sign-up](http://localhost:3000/auth/sign-up)
2. Completa el formulario de registro
3. El primer usuario se convierte automáticamente en **Admin**
4. Los usuarios subsiguientes requieren confirmación por email

### Explorar la Aplicación

Una vez autenticado, tendrás acceso a:

- **Dashboard** - Vista general de finanzas
- **Transacciones** - Registro de gastos/ingresos
- **Categorías** - Gestión de categorías
- **Cotizaciones** - Tipos de cambio
- **Suscripciones** - Servicios recurrentes
- **Activos** - Inversiones y ahorros
- **Configuración** - Ajustes y usuarios

## Comandos Útiles

```bash
# Desarrollo
pnpm dev           # Inicia el servidor de desarrollo
pnpm build         # Compila para producción
pnpm lint          # ESLint + validación de contrato de fechas
pnpm test          # Ejecuta tests

# Base de datos local (Supabase CLI — exportá DOCKER_HOST si usás Colima o Podman)
supabase start     # Inicia el stack local de Supabase
supabase stop      # Detiene el stack local
supabase db reset  # Resetea y re-aplica todas las migraciones desde cero
supabase status    # Muestra URLs y credenciales locales
```

## Estructura de Carpetas

```text
home-intelligence/
├── app/                    # Next.js App Router
│   ├── (dashboard)/       # Rutas protegidas del dashboard
│   ├── auth/              # Autenticación (login, sign-up)
│   └── api/               # API routes (si existen)
├── components/            # Componentes React reutilizables
│   ├── ui/               # shadcn/ui components
│   ├── dashboard/        # Componentes del dashboard
│   ├── transacciones/    # Componentes de transacciones
│   └── ...               # Otros módulos
├── lib/                   # Lógica de negocio
│   ├── actions/          # Server actions
│   ├── supabase/         # Clientes de Supabase
│   ├── types.ts          # Definiciones de tipos
│   └── utils.ts          # Utilidades
├── hooks/                 # Custom React hooks
├── supabase/             # Supabase CLI config y migraciones
│   ├── config.toml      # Configuración del stack local
│   └── migrations/      # Archivos de migración (formato Supabase CLI)
├── public/               # Archivos estáticos
└── docs/                 # Documentación

```

## Próximos Pasos

1. Lee la [Arquitectura del Sistema](./02-architecture.md) para entender el diseño
2. Revisa el [Esquema de Base de Datos](./03-database-schema.md)
3. Consulta la [Guía de Desarrollo](./04-development-guide.md) para las convenciones

## Troubleshooting Común

### Error: "Supabase URL/Key required"

Asegúrate de que `.env.local` existe y contiene las variables correctas.

### Error de autenticación

Verifica que el servicio de autenticación está habilitado en Supabase Dashboard.

### Tablas no encontradas

Ejecuta `supabase db reset` para aplicar todas las migraciones desde cero.

### Puerto 3000 ya en uso

```bash
# Usa un puerto diferente
PORT=3001 pnpm dev
```

Para más soluciones, consulta [Troubleshooting](./10-troubleshooting.md).

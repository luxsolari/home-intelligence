# Guía de Inicio Rápido

Esta guía te ayudará a configurar el proyecto GasFin en tu máquina local.

## Prerequisitos

Antes de comenzar, asegúrate de tener instalado:

- **Node.js** 18.x o superior
- **pnpm** (recomendado) o npm
- **Git**
- Cuenta en **Supabase** (para desarrollo local)
- Cuenta en **Vercel** (opcional, para deployment)

## Instalación

### 1. Clonar el Repositorio

```bash
git clone https://github.com/luxsolari/v0-libro-gas-fin.git
cd v0-libro-gas-fin
```

### 2. Instalar Dependencias

```bash
pnpm install
# o
npm install
```

### 3. Configurar Variables de Entorno

Crea un archivo `.env.local` en la raíz del proyecto:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=tu_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=tu_supabase_service_role_key

# Opcional: URL del sitio para redirects
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

**¿Dónde encontrar estas credenciales?**

1. Ve a tu [Dashboard de Supabase](https://supabase.com/dashboard)
2. Selecciona tu proyecto
3. Ve a Settings > API
4. Copia `Project URL` y `anon public` key
5. La `service_role` key está en la misma sección (¡mantenla segura!)

### 4. Configurar la Base de Datos

#### Opción A: Usar Supabase (Recomendado)

1. Crea un nuevo proyecto en Supabase
2. Ejecuta los scripts SQL en orden desde la carpeta `scripts/`:
   - `auth_001_setup.sql` - Configuración inicial de autenticación
   - `auth_002_add_created_by.sql` - Agrega columnas created_by
   - `auth_003_first_user_trigger.sql` - Trigger para primer usuario admin
   - `auth_004_fix_created_by_fk.sql` - Fix de foreign keys

**Para ejecutar los scripts:**

Ve a tu proyecto de Supabase > SQL Editor y ejecuta cada script en orden.

#### Opción B: Desarrollo Local con Supabase CLI

```bash
# Instalar Supabase CLI
npm install -g supabase

# Iniciar Supabase local
supabase start

# Aplicar migraciones
supabase db push
```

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
- **Importar** - Carga masiva de datos
- **Configuración** - Ajustes y usuarios

## Comandos Útiles

```bash
# Desarrollo
pnpm dev           # Inicia el servidor de desarrollo
pnpm build         # Compila para producción
pnpm start         # Inicia el servidor de producción
pnpm lint          # Ejecuta el linter

# Base de datos (con Supabase CLI)
supabase start     # Inicia Supabase local
supabase stop      # Detiene Supabase local
supabase db reset  # Resetea la base de datos
supabase gen types typescript --local > lib/database.types.ts  # Genera tipos
```

## Estructura de Carpetas

```
v0-libro-gas-fin/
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
├── scripts/              # Scripts SQL de migración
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

Ejecuta los scripts SQL en orden desde la carpeta `scripts/`.

### Puerto 3000 ya en uso

```bash
# Usa un puerto diferente
PORT=3001 pnpm dev
```

Para más soluciones, consulta [Troubleshooting](./10-troubleshooting.md).

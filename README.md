# Home Intelligence - Gestión Financiera Familiar

[![Demo en vivo](https://img.shields.io/badge/Demo-en%20vivo-2ea043?style=for-the-badge&logo=vercel)](https://home-intelligence-demo.vercel.app)
[![Built with v0](https://img.shields.io/badge/Built%20with-v0.app-black?style=for-the-badge)](https://v0.app/chat/gDqlN2TLmKe)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Ready-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com)

Aplicación web moderna de gestión financiera familiar diseñada para el mercado argentino, con soporte multi-moneda (ARS, USD Oficial, USD Crypto) y seguimiento de activos.

### ▶︎ [Probar la demo](https://home-intelligence-demo.vercel.app)

Un hogar inventado, con trece meses de historia. Entrá con **`demo@ejemplo.com`**
/ **`demo-1234`**. Es una cuenta de sólo lectura: se puede recorrer todo, no se
puede escribir nada — y eso lo garantiza RLS, no la interfaz. La demo se
reinicia sola cada hora.

![Panel principal](docs/images/dashboard-desktop-light.png)

<details>
<summary><b>Más capturas</b> — transacciones, balances, activos, proyecciones, tema oscuro y móvil</summary>

<br />

| Transacciones | Balance mensual |
| --- | --- |
| ![Transacciones](docs/images/transacciones-desktop-light.png) | ![Balance mensual](docs/images/balance-mensual-desktop-light.png) |

| Activos | Proyecciones |
| --- | --- |
| ![Activos](docs/images/activos-desktop-light.png) | ![Proyecciones](docs/images/proyecciones-desktop-light.png) |

| Tema oscuro | En el teléfono |
| --- | --- |
| ![Panel principal en tema oscuro](docs/images/dashboard-desktop-dark.png) | <img src="docs/images/dashboard-mobile-light.png" alt="Panel principal en móvil" width="260" /> |

</details>

> Las capturas salen de `pnpm seed:demo` + `pnpm screenshots` sobre un stack
> local: el hogar que se ve es inventado. El cartel `LOCAL` del sidebar es el
> badge de entorno, y dice la verdad — se tomaron en una instancia local.

## 🚀 Características

- 📊 **Dashboard Financiero** - KPIs, gráficos y resumen mensual
- 💰 **Gestión de Transacciones** - Gastos, ingresos y transferencias
- 💵 **Multi-Moneda** - ARS, USD Oficial, USD Crypto con conversión automática
- 📈 **Cotizaciones en Tiempo Real** - Integración con APIs de tipos de cambio
- 💳 **Seguimiento de Suscripciones** - Control de servicios recurrentes
- 🏦 **Gestión de Activos** - Inversiones, cripto, ahorros
- 📥 **Importación de Datos** - Carga masiva desde CSV
- 👥 **Multi-Usuario** - Roles de administrador, miembro y espectador, con alta sólo por invitación
- 🔐 **Autenticación Segura** - Powered by Supabase Auth
- 🎨 **Temas Personalizables** - Modo claro/oscuro

## 🛠️ Stack Tecnológico

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript
- **Styling**: Tailwind CSS v4, shadcn/ui
- **Backend**: Supabase (PostgreSQL + Auth + RLS)
- **Deployment**: Vercel
- **State Management**: SWR para data fetching
- **Forms**: React Hook Form + Zod
- **Charts**: Recharts

## 📚 Documentación

Documentación completa disponible en [`/docs`](./docs):

### Para Desarrolladores

- [Guía de Inicio Rápido](./docs/01-getting-started.md)
- [Arquitectura del Sistema](./docs/02-architecture.md)
- [Esquema de Base de Datos](./docs/03-database-schema.md)
- [Guía de Desarrollo](./docs/04-development-guide.md)
- [Migraciones de Base de Datos](./docs/05-database-migrations.md)
- [Migración 006 - Savings Transfers](./docs/06-migration-006-savings-transfers.md)
- [Contrato de Manejo de Fechas](./docs/14-date-handling-contract.md)
- [Plan de Rework de Historial de Sync](./docs/13-sync-history-rework-plan.md)

### Para Agentes de IA

- [Instrucciones para IA](./docs/08-ai-instructions.md)
- [Contexto del Proyecto](./docs/09-project-context.md)

### Recursos Adicionales

- [Notas de Versión](./docs/11-release-notes.md)
- [Troubleshooting](./docs/10-troubleshooting.md)

## 🚀 Inicio Rápido

### Prerequisitos

- Node.js 20.9+ (el proyecto despliega en 24.x)
- pnpm (recomendado) o npm
- Para el stack local: [Supabase CLI](https://supabase.com/docs/guides/local-development)
  y un runtime de contenedores (Docker Desktop, Colima o Podman)
- Alternativamente, una cuenta en Supabase si preferís apuntar a un proyecto remoto

### Instalación

```bash
# Clonar repositorio
git clone https://github.com/luxsolari/home-intelligence.git
cd home-intelligence

# Instalar dependencias
pnpm install

# Levantar Supabase local (aplica todas las migraciones)
supabase start

# Ver las credenciales que generó el stack local
supabase status --output env

# Configurar variables de entorno
cp .env.example .env.local
# Editar .env.local con esos valores.

# Iniciar servidor de desarrollo
pnpm dev
```

> **Ojo con los nombres de las variables.** El proyecto lee
> `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY`, no `ANON_KEY`
> ni `SERVICE_ROLE_KEY`. Usar los nombres de la documentación de Supabase hace
> que el cliente se construya con `undefined` y el error que aparece después no
> explica el motivo. Está detallado en [`.env.example`](./.env.example).

Las notas por plataforma para levantar el stack local — Docker Desktop, Colima
en macOS, Podman en Linux y WSL2 en Windows — están en la
[Guía de Inicio Rápido](./docs/01-getting-started.md); los errores concretos y
cómo salir de ellos, en [Troubleshooting](./docs/10-troubleshooting.md).

> **Podman no es Docker en un detalle que cuesta caro.** No crea el directorio
> de un bind mount si no existe: falla con `statfs ... no such file or directory`
> *después* de aplicar todas las migraciones, y revierte. Hay que correr
> `mkdir -p supabase/{snippets,functions,schemas}` una vez antes del primer
> `supabase start`. Los directorios quedan vacíos, así que git los ignora.

Visitá [http://localhost:3000](http://localhost:3000). Sin sesión, la raíz
redirige al login; como todavía no existe ninguna cuenta, ahí aparece **Crear
cuenta de administrador**, que lleva a la configuración inicial en `/auth/setup`.
Ese recorrido crea la cuenta administradora del hogar, le pone nombre, define la
zona horaria y carga las primeras cuentas. Si se interrumpe, se retoma donde
quedó.

A partir de ahí el registro es **sólo por invitación**. Un administrador genera
un código de un solo uso desde *Administración → Usuarios*, elige con qué rol
se va a registrar quien lo use y, si quiere, lo ata a una dirección de email.

### Datos de ejemplo

Para ver la aplicación con algo adentro —y para sacar capturas sin usar datos
reales— hay un hogar ficticio listo para cargar:

```bash
pnpm seed:demo            # sobre una base recién migrada
pnpm seed:demo --reset    # borra lo que haya y vuelve a sembrar
```

Genera trece meses de historia: sueldos con aguinaldo en junio y diciembre,
gastos fijos, supermercado, salidas, una compra de dólares por mes, seis
suscripciones, una cartera con tres activos y su curva de valuación, y la
serie de cotizaciones. Además deja los compromisos fijos del mes que viene
cargados como proyecciones, así `/proyecciones` muestra la pantalla con datos y
no el estado vacío. Después entrás con cualquiera de estas cuentas
(contraseña `demo-1234` en las tres, **sólo en una instancia local**):

| Cuenta | Rol | Qué puede hacer |
| --- | --- | --- |
| `ana@ejemplo.com` | admin | Todo: usuarios, invitaciones, configuración |
| `bruno@ejemplo.com` | member | Sus propios registros; pide bajas |
| `clara@ejemplo.com` | viewer | Sólo lectura |

> El script escribe con la clave de servicio y se saltea RLS, así que **se niega
> a correr si `NEXT_PUBLIC_SUPABASE_URL` no apunta a localhost**, y también se
> niega a pisar una base que ya tenga perfiles, salvo que le pases `--reset`.
>
> La única excepción es `--remote`, que existe para instalar la demo pública en
> su propio proyecto: rechaza cualquier destino que ya tenga cuentas, y rechaza
> `--reset` en la misma corrida. Volver a sembrar una demo ya sembrada es por
> eso dos pasos, no un flag — está en [`supabase/demo/README.md`](./supabase/demo/README.md).
> `--demo` agrega la cuenta pública `demo@ejemplo.com` como `viewer`, última de
> todas, para que el trigger de primer usuario no pueda convertirla en admin.

> **`demo-1234` es una comodidad local, no una credencial de la demo pública.**
> Ana es `admin` y Bruno es `member`, y el reset horario sólo borra lo que creó
> la cuenta publicada — así que quien entrara como Ana podría vaciar el hogar y
> nada lo repondría. Por eso `--demo` les pone a las tres una contraseña
> aleatoria que no se imprime en ningún lado: en una demo pública la única
> credencial publicable es la del `viewer`.

### Capturas

Las capturas de `docs/images/` se generan con un script, no a mano: se pudren en
cuanto la interfaz se mueve, y regenerarlas tiene que ser un comando o no pasa.

```bash
npx playwright install chromium   # una sola vez
pnpm dev                          # en otra terminal
pnpm screenshots
```

Recorre las pantallas principales en dos tamaños (1440×960 y 390×844) y en tema
claro y oscuro, con locale `es-AR` y la zona horaria de Buenos Aires fijos para
que las tandas sean comparables entre sí. Desactiva el modo privacidad antes del
primer pintado — si no, sale todo borroso.

Acepta `--theme`, `--viewport`, `--only`, `--url`, `--email`, `--password` y
`--scale`; por ejemplo `pnpm screenshots --only=dashboard,activos --theme=dark`.
El `--scale` es el device pixel ratio y viene en 1: a 1440 de ancho ya alcanza
para un README, y el 2 cuadruplica los bytes que quedan en el historial de git
en cada regeneración. Para impresión o zoom, `--scale=2`.

`docs/images/` no guarda las 44 capturas que produce una corrida completa, sino
las que el README usa. El resto se regenera con el mismo comando cuando hagan
falta; que `git status` las muestre como sin seguimiento es lo esperado.

> En imágenes de CI o sandboxes que ya traen Chromium con otro número de build,
> `PLAYWRIGHT_CHROMIUM_EXECUTABLE` apunta el script a ese binario en vez de al
> que administra Playwright.

## 🏗️ Estructura del Proyecto

```
home-intelligence/
├── app/                 # Next.js App Router
│   ├── (dashboard)/    # Rutas protegidas
│   └── auth/           # Autenticación
├── components/         # Componentes React
│   ├── ui/            # shadcn/ui components
│   └── [feature]/     # Feature components
├── lib/               # Lógica de negocio
│   ├── actions/       # Server Actions
│   ├── supabase/      # Clientes Supabase
│   └── types.ts       # TypeScript types
├── scripts/           # Herramientas de desarrollo
├── supabase/
│   └── migrations/    # Migraciones SQL (fuente de verdad del esquema)
└── docs/              # Documentación
```

## 🔧 Comandos Disponibles

```bash
pnpm dev          # Servidor de desarrollo
pnpm seed:demo    # Llena un stack LOCAL con un hogar de ejemplo
pnpm screenshots  # Captura las pantallas a docs/images/ (requiere la app corriendo)
pnpm build        # Build de producción
pnpm start        # Servidor de producción
pnpm typecheck    # Chequeo de tipos
pnpm lint         # ESLint + validación del contrato de fechas
pnpm lint:dates   # Sólo la validación del contrato de fechas
pnpm test         # Tests (vitest)
pnpm test:watch   # Tests en modo watch
```

> `pnpm lint` **no** chequea tipos: es `eslint . && pnpm lint:dates`. Para tipos,
> `pnpm typecheck`. Un lint en verde no dice nada sobre si el proyecto compila.

## 🤝 Contribuir

1. Fork el proyecto
2. Crea tu branch **desde `develop`** (`git checkout develop && git checkout -b feat/lo-que-sea`)
3. Commit con [Conventional Commits](https://www.conventionalcommits.org/) (`git commit -m 'feat: agrega tal cosa'`)
4. Push al branch (`git push origin feat/lo-que-sea`)
5. Abre un Pull Request **contra `develop`**

`develop` es la branch por defecto y de donde salen las previews; `main` es la
branch de release, y es la que siguen tanto el deploy del hogar como la demo.

Ver [Guía de Desarrollo](./docs/04-development-guide.md) para convenciones y mejores prácticas.

## 🐛 Reportar Issues

Si encuentras un bug o tienes una sugerencia:

1. Busca en [Issues](https://github.com/luxsolari/home-intelligence/issues) existentes
2. Si no existe, crea uno nuevo con:
   - Descripción clara del problema
   - Pasos para reproducir
   - Comportamiento esperado vs actual
   - Screenshots si aplica

## 📝 Licencia

Este proyecto está bajo licencia MIT. Ver [LICENSE](./LICENSE) para más detalles.

## 🔗 Enlaces

- **Demo pública**: [https://home-intelligence-demo.vercel.app](https://home-intelligence-demo.vercel.app) — `demo@ejemplo.com` / `demo-1234`
- **Chat de v0**: [https://v0.app/chat/gDqlN2TLmKe](https://v0.app/chat/gDqlN2TLmKe)
- **Documentación Completa**: [/docs](./docs)

> No hay un enlace a la instancia productiva porque es el hogar de una familia,
> no un producto: está detrás de Vercel Authentication y no acepta registros.
> Lo que se puede recorrer es la demo, y lo que se puede levantar es una
> instancia propia siguiendo el inicio rápido.

## 👥 Autores

- **Luciano Laje (Lux Solari)** - Desarrollo inicial

## 🙏 Agradecimientos

- [v0.app](https://v0.app) por la plataforma de desarrollo
- [Vercel](https://vercel.com) por el hosting
- [Supabase](https://supabase.com) por el backend
- [shadcn](https://ui.shadcn.com) por los componentes UI

---

**Última actualización**: Septiembre 2026  
**Versión**: 0.31.1

*Automatically synced with [v0.app](https://v0.app) deployments*

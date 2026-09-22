# Home Intelligence - Gestión Financiera Familiar

[![Demo en vivo](https://img.shields.io/badge/Demo-en%20vivo-2ea043?style=for-the-badge&logo=vercel)](https://home-intelligence-demo.vercel.app)
[![Built with v0](https://img.shields.io/badge/Built%20with-v0.app-black?style=for-the-badge)](https://v0.app/chat/gDqlN2TLmKe)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Ready-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com)

Aplicación web moderna de gestión financiera familiar diseñada para el mercado argentino, con soporte multi-moneda (ARS, USD Oficial, USD Crypto) y seguimiento de activos.

### ▶︎ [Probar la demo](https://home-intelligence-demo.vercel.app)

Un hogar inventado, con trece meses de historia. Dos cuentas para entrar, las
dos con la clave **`demo-1234`**:

- **`bruno@ejemplo.com`** — miembro: podés crear, editar y borrar tus propios
  registros, y ver el circuito de aprobación para todo lo que sea de otro.
- **`clara@ejemplo.com`** — espectadora: sólo lectura.

Lo que cada una puede hacer lo decide RLS, no la interfaz. Y la demo vuelve a su
estado original **cada hora**, así que se puede probar cualquier cosa sin
romper nada.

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
- 👥 **Multi-Usuario** - Roles de administrador, miembro y espectador, con alta sólo por invitación
- 🔐 **Autenticación Segura** - Powered by Supabase Auth
- 🎨 **Temas Personalizables** - Modo claro/oscuro

## 🛠️ Stack Tecnológico

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript
- **Styling**: Tailwind CSS v4, shadcn/ui
- **Backend**: Supabase (PostgreSQL + Auth + RLS)
- **Deployment**: Vercel
- **State Management**: SWR para data fetching
- **Formularios**: estado de React + Server Actions; Zod valida del lado del servidor
- **Charts**: Recharts

## 📚 Documentación

Índice completo en [`docs/`](./docs/README.md) — inicio rápido, arquitectura,
esquema, migraciones, contrato de fechas y troubleshooting.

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
> `--demo` publica a Bruno y Clara con `demo-1234` y le deja a Ana una clave
> aleatoria que no se imprime, además de sembrar `member_permissions`.

> **En una demo pública, Ana queda afuera.** El reset horario restaura el hogar
> completo a un estado capturado, así que ya no importa quién borre qué: se
> repone igual. Lo que el reset no cubre es `settings`, y una invitación
> canjeada dentro de la hora crea una cuenta que el reset reporta pero no
> elimina — las dos cosas requieren ser `admin`. Por eso `--demo` le pone a Ana
> una contraseña aleatoria que no se imprime, y además su cuenta queda baneada
> en el proyecto de la demo. Bruno y Clara sí se publican.

## 🤝 Contribuir

1. Fork el proyecto
2. Crea tu branch **desde `develop`** (`git checkout develop && git checkout -b feat/lo-que-sea`)
3. Commit con [Conventional Commits](https://www.conventionalcommits.org/) (`git commit -m 'feat: agrega tal cosa'`)
4. Push al branch (`git push origin feat/lo-que-sea`)
5. Abre un Pull Request **contra `develop`**

`develop` es la branch por defecto y de donde salen las previews; `main` es la
branch de release, y es la que siguen tanto el deploy del hogar como la demo.

Ver [Guía de Desarrollo](./docs/04-development-guide.md) para convenciones y mejores prácticas.

## 📝 Licencia

Este proyecto está bajo licencia MIT. Ver [LICENSE](./LICENSE) para más detalles.

## 🔗 Enlaces

- **Demo pública**: [https://home-intelligence-demo.vercel.app](https://home-intelligence-demo.vercel.app) — `bruno@ejemplo.com` (miembro) o `clara@ejemplo.com` (espectadora), clave `demo-1234`
- **Chat de v0**: [https://v0.app/chat/gDqlN2TLmKe](https://v0.app/chat/gDqlN2TLmKe)
- **Documentación Completa**: [/docs](./docs)

> No hay un enlace a la instancia productiva porque es el hogar de una familia,
> no un producto: está detrás de Vercel Authentication y no acepta registros.
> Lo que se puede recorrer es la demo, y lo que se puede levantar es una
> instancia propia siguiendo el inicio rápido.

## 👥 Autores

- **Luciano Laje (Lux Solari)** - Desarrollo inicial

Construido con [v0.app](https://v0.app), desplegado en
[Vercel](https://vercel.com), con [Supabase](https://supabase.com) detrás y
componentes de [shadcn/ui](https://ui.shadcn.com).

# Levantar el proyecto localmente

Una sola secuencia. Las diferencias entre sistemas operativos son una variable
de entorno, y están en la tabla del paso 3.

Todo corre contra un stack de Supabase local — Postgres, Auth y PostgREST en
contenedores. No hace falta una cuenta de Supabase ni tocar ningún proyecto
remoto.

## Prerequisitos

| | |
|---|---|
| **Node.js** | 20.9 o superior. Next.js 16 lo exige; con 18 la aplicación no arranca |
| **pnpm** | `npm install -g pnpm` |
| **Git** | |
| **Un runtime de contenedores** | Docker Desktop, [Colima](https://github.com/abiosoft/colima) en macOS, o [Podman](https://podman.io/) rootless en Linux |
| **Supabase CLI** | macOS: `brew install supabase/tap/supabase` · resto: [guía oficial](https://supabase.com/docs/guides/local-development/cli/getting-started) |

## 1. Clonar e instalar

```bash
git clone https://github.com/luxsolari/home-intelligence.git
cd home-intelligence
pnpm install
```

## 2. Sólo Podman: crear los directorios que monta el CLI

```bash
systemctl --user enable --now podman.socket   # una sola vez, sin sudo
mkdir -p supabase/{snippets,functions,schemas}
```

Docker crea solo el directorio de un bind mount que no existe; Podman no. Sin
esto, `supabase start` falla con `statfs ... no such file or directory`
**después** de aplicar todas las migraciones, y revierte. Los directorios
quedan vacíos, así que git los ignora.

## 3. Levantar el stack

```bash
supabase start
supabase status -o env    # imprime las credenciales locales
```

`supabase start` aplica todas las migraciones en el primer arranque. **No
corras `supabase db reset`** en una instalación nueva: no hace falta y borra
los datos.

El CLI necesita saber dónde está el socket del runtime:

| Sistema | Qué hace falta |
|---|---|
| Docker Desktop (Windows/macOS) | Nada. El socket se configura solo |
| Colima (macOS) | `export DOCKER_HOST="unix://$HOME/.colima/default/docker.sock"` |
| Podman rootless (Linux) | `export DOCKER_HOST="unix:///run/user/$(id -u)/podman/podman.sock"` |
| Windows | Usá WSL2 con la integración de Docker Desktop y corré todo desde ahí; los comandos son los de Linux |

Poné el `export` en tu `~/.bashrc` o `~/.zshrc` para no repetirlo.

## 4. Variables de entorno

```bash
cp .env.example .env.local
```

`.env.example` documenta cada variable y por qué existe. Completá las dos
claves con lo que imprimió `supabase status -o env`. `.env.local` está en
`.gitignore` y se crea en cada máquina.

> **El error que más tiempo cuesta.** El código lee
> `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY` — **no**
> `ANON_KEY` ni `SERVICE_ROLE_KEY`, que son los nombres que usa la
> documentación de Supabase. Si usás esos, el cliente se construye con
> `undefined` como clave y el error que aparece después no menciona la causa.
> Ver `lib/supabase/{client,server,admin}.ts`.

## 5. Arrancar

```bash
pnpm dev
```

[http://localhost:3000](http://localhost:3000). Sin sesión, la raíz redirige al
login; como todavía no existe ninguna cuenta, aparece **Crear cuenta de
administrador**, que lleva a la configuración inicial en `/auth/setup`. Ese
recorrido crea la cuenta administradora, le pone nombre al hogar, define la
zona horaria y carga las primeras cuentas. Si se interrumpe, se retoma donde
quedó.

A partir de ahí el registro es **sólo por invitación**: un administrador genera
un código de un solo uso desde *Administración → Usuarios*, elige el rol y, si
quiere, lo ata a una dirección de email. No hay email de confirmación ni
recuperación de contraseña — la aplicación no manda correo.

## 6. Datos de ejemplo

Una base recién migrada está vacía. Para ver la aplicación con algo adentro:

```bash
pnpm seed:demo            # sobre una base recién migrada
pnpm seed:demo --reset    # borra lo que haya y vuelve a sembrar
```

Trece meses de un hogar inventado: sueldos con aguinaldo, gastos fijos,
supermercado, una compra de dólares por mes, seis suscripciones, una cartera
con tres activos y su curva de valuación, la serie de cotizaciones, y los
compromisos del mes que viene como proyecciones. Después entrás con
`ana@ejemplo.com` (admin), `bruno@ejemplo.com` (member) o `clara@ejemplo.com`
(viewer), contraseña `demo-1234` en las tres.

> El script escribe con la clave de servicio y se saltea RLS, así que **se
> niega a correr si `NEXT_PUBLIC_SUPABASE_URL` no apunta a localhost**, y se
> niega a pisar una base que ya tenga perfiles salvo que le pases `--reset`.

## Comandos

`pnpm dev`, `pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm lint`. La lista
completa está en `package.json`.

> `pnpm lint` **no** chequea tipos: es `eslint`, el contrato de fechas y la
> paridad de los archivos de agente. Para tipos, `pnpm typecheck`.

## Cuando algo falla

[Troubleshooting](./10-troubleshooting.md) tiene los errores concretos de este
proyecto y cómo salir de ellos.

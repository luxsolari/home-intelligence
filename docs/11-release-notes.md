# Proceso de Release y Changelog

Cada vez que se publica una nueva versión de Home Intelligence, hay que actualizar tres lugares. Este documento explica cómo hacerlo.

---

## Archivos involucrados

| Archivo | Qué contiene |
|---------|-------------|
| `CHANGELOG.md` | Changelog para desarrolladores, formato [Keep a Changelog](https://keepachangelog.com/en/1.0.0/) — historial técnico completo |
| `lib/changelog.ts` | Source of truth público: versiones, fechas, cambios y `APP_VERSION` |
| `components/layout/sidebar.tsx` | Muestra la versión actual en el nav secundario (se actualiza automáticamente via `APP_VERSION`) |
| `app/about/page.tsx` | Página pública `/about` — consume `CHANGELOG` y `APP_VERSION` directamente, no requiere cambios manuales |

---

## Esquema de versiones

El proyecto usa una extensión de 4 partes: **`MAJOR.MINOR.PATCH-HOTFIX`**

| Segmento | Cuándo incrementar |
|----------|--------------------|
| `MAJOR`  | Cambios incompatibles hacia atrás |
| `MINOR`  | Features nuevas (`feat:`) |
| `PATCH`  | Correcciones de bugs (`fix:`) |
| `HOTFIX` | Parche urgente sobre un PATCH ya publicado en producción (ej: `0.5.3-1`) |

El segmento `-HOTFIX` se **omite** cuando es cero — una release normal es `0.5.3`, no `0.5.3-0`.

---

## Pasos al publicar una nueva versión

### 1. Actualizar `lib/changelog.ts`

Incrementar `APP_VERSION` con el esquema de 4 partes y agregar una nueva entrada al **inicio** del array `CHANGELOG`:

Los cambios visibles para usuarios que se agregan en un PR van primero a `UNRELEASED_CHANGES`, que `/about` muestra como "En preparación" sin cambiar la versión actual. Al publicar, mover esas entradas a la nueva versión de `CHANGELOG` y dejar `UNRELEASED_CHANGES` vacío. No fecharlas ni presentarlas como publicadas antes de la release.

```ts
export const APP_VERSION = "0.5.0"   // ← incrementar (4-part: MAJOR.MINOR.PATCH o MAJOR.MINOR.PATCH-HOTFIX)

export const CHANGELOG: ChangelogVersion[] = [
  {
    version: "0.5.0",
    date: "2026-04-01",              // ← fecha real de publicación (YYYY-MM-DD)
    title: "Nombre del Release",     // ← ver guía de títulos abajo
    description:                     // ← resumen de 1-2 oraciones (opcional)
      "Descripción breve de los cambios más importantes.",
    changes: [
      {
        type: "new",                 // "new" | "improved" | "fixed" | "removed"
        title: "Nombre del cambio",
        description: "Descripción concisa de qué hace y por qué importa.",
      },
      // ... más cambios
    ],
  },
  // versiones anteriores siguen debajo...
]
```

### 2. Actualizar `CHANGELOG.md`

Este archivo es el changelog **orientado a desarrolladores** — más detallado y técnico que el público. Sigue el estándar [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

Agregar una nueva entrada al inicio del archivo, justo debajo de `[Unreleased]`:

```md
## [0.5.3] - 2026-03-11        ← normal release
## [0.5.3-1] - 2026-03-12      ← hotfix on top of 0.5.3

### Added
- Descripción de nuevas features.

### Changed
- Descripción de mejoras a features existentes.

### Fixed
- Descripción de bugs corregidos.

### Removed
- Descripción de features eliminadas.
```

> **Diferencia clave**: `lib/changelog.ts` es el changelog público (user-facing, en español, orientado al usuario final). `CHANGELOG.md` es el changelog privado (developer-facing, más técnico, en inglés o español).

### 3. Verificar que el sidebar muestra la versión correcta

El sidebar lee `APP_VERSION` directamente desde `lib/changelog.ts`:

```ts
// components/layout/sidebar.tsx
import { APP_VERSION } from "@/lib/changelog"
// aparece como: "Acerca de · v0.5.0"
```

No requiere edición manual — con paso 1 alcanza.

### 4. Aplicar migraciones a producción (si el release incluye migraciones)

> ⚠️ **Crítico**: si el release agrega columnas o tablas que el código nuevo filtra o referencia, la migración **debe aplicarse antes o al mismo tiempo que el deploy**. Si el código llega a producción primero y la columna no existe, las queries fallan silenciosamente y los datos desaparecen de la UI.

```bash
supabase db push
```

Esto empuja solo las migraciones pendientes (las que aún no están registradas en el proyecto remoto). Es seguro correrlo aunque no haya migraciones nuevas — simplemente confirma que todo está en sync.

**Cómo verificar si el release tiene migraciones:** revisar si el PR incluye archivos nuevos en `supabase/migrations/`. Si los tiene, este paso es obligatorio.

### 5. Build y deploy

```bash
pnpm build   # verificar sin errores
# luego deploy normal (Vercel)
```

---

## Tipos de cambio

| Tipo | Cuándo usarlo | Color en UI |
|------|--------------|-------------|
| `new` | Feature nueva | Verde |
| `improved` | Mejora a algo existente | Azul |
| `fixed` | Bug corregido | Ámbar |
| `removed` | Feature eliminada | Rojo |

---

## Estructura de `ChangelogVersion`

```ts
interface ChangelogVersion {
  version: string       // semver: "0.5.0"
  date: string          // ISO date: "2026-04-01"
  title: string         // nombre corto del release
  description?: string  // resumen opcional (aparece en itálica)
  changes: ChangelogChange[]
}

interface ChangelogChange {
  type: "new" | "improved" | "fixed" | "removed"
  title: string         // nombre corto del cambio (aparece en negrita)
  description: string   // explicación para el usuario final
}
```

---

## Página pública `/about`

La ruta `/about` está **fuera del grupo `(dashboard)`** — es pública, no requiere autenticación. Renderiza el changelog completo en formato timeline.

- Accesible desde el sidebar (link "Acerca de · vX.Y.Z")
- Estáticamente pre-renderizada (`○` en el build output)
- Se actualiza automáticamente al modificar `lib/changelog.ts`

---

## Checklist de release

- [ ] `APP_VERSION` incrementado en `lib/changelog.ts` (esquema `MAJOR.MINOR.PATCH` o `MAJOR.MINOR.PATCH-HOTFIX-N`)
- [ ] `version` en `package.json` sincronizado con `APP_VERSION`
- [ ] Nueva entrada agregada al inicio de `CHANGELOG` en `lib/changelog.ts`
- [ ] Nueva entrada agregada a `CHANGELOG.md` (formato Keep a Changelog)
- [ ] `date` corresponde a la fecha real de publicación
- [ ] Todos los cambios significativos documentados en ambos changelogs
- [ ] `pnpm build` sin errores
- [ ] **Si el PR incluye archivos en `supabase/migrations/`**: correr `supabase db push` **antes del deploy**, no después. El paso 4 explica por qué: si el código nuevo lee una columna que todavía no existe, las queries fallan. "Inmediatamente después" era la redacción anterior de este ítem y contradecía al paso 4
- [ ] **Si la migración es retrocompatible** (columnas nuevas nullable, índices, funciones y policies cuyo comportamiento no cambia con los datos existentes), aplicarla antes es además seguro: el código que ya está en producción la ignora. Si **no** es retrocompatible, el deploy y la migración tienen que coordinarse en la misma ventana
- [ ] **En plan hobby los previews usan el proyecto de producción**, así que un preview de un PR con migraciones pendientes ya está consultando un esquema que no las tiene. Un build verde de Vercel no prueba nada: esas rutas son dinámicas y las queries recién corren en cada request
- [ ] Verificar `/about` en staging/producción

---

## Guía de títulos de release

El título (`title`) de cada versión es el nombre público del release. Debe ser **profesional pero con personalidad** — evocador, no literal. Piensa en un buen nombre de álbum o película, no en el asunto de un ticket de Jira.

### Criterios

- **Corto**: 2–4 palabras. Si necesita más, está describiendo, no titulando.
- **Evocador**: captura el *espíritu* del release, no el inventario de cambios.
- **En español**: idioma principal del proyecto.
- **Sin jerga técnica**: el usuario final lo lee en `/about`.

### Fórmulas que funcionan bien

| Patrón | Ejemplo |
|--------|---------|
| Adjetivo + sustantivo | "Pulido Visual", "Control Total" |
| Sustantivo metafórico | "Sala de Máquinas", "Puertas Abiertas" |
| Verbo + sustantivo | "Vista Clara", "Orden Doméstico" |
| Nombre propio / referencia | "Modo Auditor", "El Centinela" |

### Ejemplos de la historia del proyecto

| Versión | Título actual | Alternativa con más personalidad |
|---------|--------------|----------------------------------|
| 0.5.2 | Auto-Refresco y Hub de Administración | "Sala de Máquinas" |
| 0.5.1 | Pulido Visual | ✓ ya es bueno |
| 0.5.0 | Permisos de Alcance Cruzado | "El Auditor" |
| 0.4.3 | Parche de Permisos de Eliminación | "Guardián" |

### Lo que hay que evitar

- Listas de features: *"Permisos, Categorías y Correcciones"* → demasiado literal
- Tecnicismos: *"Refactor de Server Actions"* → nadie sabe qué es eso
- Genérico: *"Mejoras y fixes"* → no dice nada

---

**Última actualización**: Junio 2026

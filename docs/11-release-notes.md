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

## Pasos al publicar una nueva versión

### 1. Actualizar `lib/changelog.ts`

Incrementar `APP_VERSION` y agregar una nueva entrada al **inicio** del array `CHANGELOG`:

```ts
export const APP_VERSION = "0.5.0"   // ← incrementar

export const CHANGELOG: ChangelogVersion[] = [
  {
    version: "0.5.0",
    date: "2026-04-01",              // ← fecha real de publicación (YYYY-MM-DD)
    title: "Nombre del Release",     // ← título corto evocador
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
## [0.5.1] - 2026-03-11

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

### 3. Build y deploy

```bash
pnpm build   # verificar sin errores
# luego deploy normal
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

- [ ] `APP_VERSION` incrementado en `lib/changelog.ts`
- [ ] `version` en `package.json` sincronizado con `APP_VERSION`
- [ ] Nueva entrada agregada al inicio de `CHANGELOG` en `lib/changelog.ts`
- [ ] Nueva entrada agregada a `CHANGELOG.md` (formato Keep a Changelog)
- [ ] `date` corresponde a la fecha real de publicación
- [ ] Todos los cambios significativos documentados en ambos changelogs
- [ ] `pnpm build` sin errores
- [ ] Verificar `/about` en staging/producción

---

**Última actualización**: Marzo 2026

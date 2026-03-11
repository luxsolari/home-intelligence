# Proceso de Release y Changelog

Cada vez que se publica una nueva versión de Home Intelligence, hay que actualizar tres lugares. Este documento explica cómo hacerlo.

---

## Archivos involucrados

| Archivo | Qué contiene |
|---------|-------------|
| `lib/changelog.ts` | Source of truth: versiones, fechas, cambios y `APP_VERSION` |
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

### 2. Verificar que el sidebar muestra la versión correcta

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
- [ ] Nueva entrada agregada al inicio de `CHANGELOG`
- [ ] `date` corresponde a la fecha real de publicación
- [ ] Todos los cambios significativos documentados
- [ ] `pnpm build` sin errores
- [ ] Verificar `/about` en staging/producción

---

**Última actualización**: Marzo 2026

# Documentación

| Documento | Qué contiene |
|---|---|
| [01 — Inicio rápido](./01-getting-started.md) | Instalación, stack local de Supabase, primer arranque |
| [02 — Arquitectura](./02-architecture.md) | Capas, flujos de datos, patrones y decisiones |
| [03 — Esquema de base de datos](./03-database-schema.md) | Tablas, relaciones, RLS |
| [04 — Guía de desarrollo](./04-development-guide.md) | Convenciones y prácticas |
| [05 — Migraciones](./05-database-migrations.md) | Flujo de trabajo y lista de migraciones |
| [10 — Troubleshooting](./10-troubleshooting.md) | Errores concretos y cómo salir de ellos |
| [11 — Notas de versión](./11-release-notes.md) | Proceso de release y convenciones del changelog |
| [14 — Contrato de fechas](./14-date-handling-contract.md) | Reglas de fecha y zona horaria. Crítico |
| [DESIGN_SYSTEM](./DESIGN_SYSTEM.md) | El contrato visual Tri-Swiss |
| [TECHNICAL_DEBT](./TECHNICAL_DEBT.md) | Deuda técnica conocida |
| [09 — Contexto del proyecto](./09-project-context.md) | Historia y decisiones de diseño |

La numeración tiene huecos y así se queda: renumerar rompería los enlaces que
ya existen, y este índice hace el trabajo que la numeración correlativa hacía.

## Qué se quitó en 0.31.1, y dónde está

Cinco documentos, 2168 líneas. Ninguno se perdió — están en el historial de
git, que es donde vive un documento cuyo valor es histórico.

| Documento | Por qué |
|---|---|
| `06-migration-006-savings-transfers.md` | Plan de una migración de marzo de 2026, versión 006 de base de datos. Vamos por la 098 |
| `13-sync-history-rework-plan.md` | Plan de ejecución de una rama que ya no existe |
| `15-multi-account-completion-plan.md` | "Plan de finalización v0.9.0". Estamos en 0.31.1 |
| `16-investments-module-design.md` | Diseño del módulo de inversiones, marcado "Draft for review", objetivo v0.15.0+. Se implementó |
| `08-ai-instructions.md` | Tercera copia de las instrucciones para agentes, en español. `CLAUDE.md` y `AGENTS.md` son las que un agente carga |

### Y en 0.33.0, dos árboles enteros

`docs/superpowers/` (30 archivos, 16.012 líneas) y `docs/reviews/` (1 archivo).

Planes de implementación y documentos de diseño de funcionalidades que ya se
construyeron: permisos por miembro, notificaciones de solicitudes, el rediseño
de Activos, los KPI de proyecciones, la fila de KPI del panel, el badge de
entorno, el favicon. Todos fechados entre marzo y agosto de 2026, todos
implementados. Una vez que la función existe, el código es la verdad y el plan
es historia.

Se pasaron por alto en la limpieza de 0.32.0 porque el barrido miró `docs/*.md`
y no entró en los subdirectorios. Se recuperan igual que los otros, con
`git log --diff-filter=D`.

Para recuperar cualquiera:

```sh
git log --oneline --diff-filter=D -- docs/16-investments-module-design.md
git show <commit>^:docs/16-investments-module-design.md
```

## Dónde está el resto

El sistema visual y los assets de marca viven fuera del repositorio, en la
bóveda de Obsidian (`04-Programming-craft/Home-Intelligence/`): son material de
referencia y de diseño, no código. `DESIGN_SYSTEM.md` acá mantiene el contrato
que gobierna los componentes, que sí es cosa del repositorio.

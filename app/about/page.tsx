import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Sparkles, Zap, Bug, Trash2, ArrowLeft, Calendar, Tag } from "lucide-react"
import { CHANGELOG, UNRELEASED_CHANGES, APP_VERSION, APP_NAME, type ChangelogChange } from "@/lib/changelog"
import { cn } from "@/lib/utils"

const TYPE_CONFIG: Record<
  ChangelogChange["type"],
  { label: string; icon: React.ElementType; className: string; dotClass: string }
> = {
  new: {
    label: "Nuevo",
    icon: Sparkles,
    className: "font-bold text-foreground",
    dotClass: "bg-foreground",
  },
  improved: {
    label: "Mejora",
    icon: Zap,
    className: "text-foreground",
    dotClass: "bg-foreground/70",
  },
  fixed: {
    label: "Corrección",
    icon: Bug,
    className: "text-muted-foreground",
    dotClass: "bg-muted-foreground/40",
  },
  removed: {
    label: "Eliminado",
    icon: Trash2,
    className: "text-primary",
    dotClass: "bg-primary",
  },
}

function ChangeItem({ change }: { change: ChangelogChange }) {
  const config = TYPE_CONFIG[change.type]
  const Icon = config.icon
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 shrink-0">
        <Icon className={cn("h-4 w-4", config.className)} />
      </div>
      <div>
        <p className="text-sm font-medium leading-snug">{change.title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground leading-relaxed">{change.description}</p>
      </div>
    </div>
  )
}

function VersionBlock({
  entry,
  isLatest,
}: {
  entry: (typeof CHANGELOG)[number]
  isLatest: boolean
}) {
  const date = new Date(entry.date + "T00:00:00")
  const formatted = date.toLocaleDateString("es-AR", { year: "numeric", month: "long", day: "numeric" })

  const grouped = (["new", "improved", "fixed", "removed"] as const).map((type) => ({
    type,
    items: entry.changes.filter((c) => c.type === type),
  })).filter((g) => g.items.length > 0)

  return (
    <div className="relative grid gap-6 md:grid-cols-[200px_1fr]">
      {/* Left: version meta */}
      <div className="md:text-right">
        <div className="flex items-center gap-2 md:justify-end">
          <span className="font-mono text-lg font-bold tracking-tight">v{entry.version}</span>
          {isLatest && (
            <Badge className="text-[10px] h-4 px-1.5 bg-primary text-primary-foreground">
              Actual
            </Badge>
          )}
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground md:justify-end">
          <Calendar className="h-3 w-3" />
          {formatted}
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground md:justify-end">
          <Tag className="h-3 w-3" />
          {entry.title}
        </div>
      </div>

      {/* Connector line (desktop) */}
      <div className="absolute left-[200px] top-2 hidden h-full md:block">
        <div className="relative h-full w-px bg-border">
          <div className={cn(
            "absolute -left-[4px] top-[6px] h-2.5 w-2.5 rounded-full border-2 border-background",
            isLatest ? "bg-primary" : "bg-muted-foreground/40",
          )} />
        </div>
      </div>

      {/* Right: content */}
      <div className="md:pl-8">
        {entry.description && (
          <p className="mb-4 text-sm text-muted-foreground leading-relaxed border-l-2 border-primary/30 pl-3 italic">
            {entry.description}
          </p>
        )}
        <div className="space-y-6">
          {grouped.map(({ type, items }) => {
            const config = TYPE_CONFIG[type]
            return (
              <div key={type}>
                <p className={cn("mb-3 text-xs font-semibold uppercase tracking-wider", config.className)}>
                  {config.label}
                </p>
                <div className="space-y-4">
                  {items.map((change, i) => (
                    <ChangeItem key={i} change={change} />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default function AboutPage() {
  return (
    <div className="min-h-screen">
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center bg-primary">
              <span className="font-display text-xs font-bold text-primary-foreground">H</span>
            </div>
            <span className="font-display font-bold">{APP_NAME}</span>
            <span className="font-mono text-xs text-muted-foreground">v{APP_VERSION}</span>
          </div>
          <Link
            href="/"
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a la app
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12">
        {/* Hero */}
        <div className="mb-14 space-y-3">
          <h1 className="font-display text-3xl font-bold tracking-tight">Notas de versión</h1>
          <p className="text-muted-foreground max-w-2xl">
            Seguí la evolución de {APP_NAME} — todas las novedades, mejoras y correcciones de cada versión, organizadas
            cronológicamente.
          </p>

          {/* Stats strip */}
          <div className="mt-6 flex flex-wrap gap-6 border-t pt-6">
            {[
              { label: "Versión actual", value: `v${APP_VERSION}` },
              { label: "Última actualización", value: new Date(CHANGELOG[0].date + "T00:00:00").toLocaleDateString("es-AR", { year: "numeric", month: "long", day: "numeric" }) },
              { label: "Total de versiones", value: String(CHANGELOG.length) },
              {
                label: "Cambios publicados",
                value: String(CHANGELOG.reduce((acc, v) => acc + v.changes.length, 0)),
              },
            ].map((stat) => (
              <div key={stat.label}>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="font-mono text-sm font-semibold">{stat.value}</p>
              </div>
            ))}
          </div>
        </div>

        {UNRELEASED_CHANGES.length > 0 && (
          <section className="mb-12 grid gap-6 border-b pb-10 md:grid-cols-[200px_1fr]" aria-labelledby="unreleased-title">
            <div className="md:text-right">
              <h2 id="unreleased-title" className="font-mono text-lg font-bold tracking-tight">En preparación</h2>
              <p className="mt-1 text-xs text-muted-foreground">Próxima versión</p>
            </div>
            <div className="space-y-4 md:pl-8">
              {UNRELEASED_CHANGES.map((change) => (
                <ChangeItem key={change.title} change={change} />
              ))}
            </div>
          </section>
        )}

        {/* Legend */}
        <div className="mb-10 flex flex-wrap gap-4">
          {(Object.entries(TYPE_CONFIG) as [ChangelogChange["type"], typeof TYPE_CONFIG[keyof typeof TYPE_CONFIG]][]).map(([type, config]) => {
            const Icon = config.icon
            return (
              <div key={type} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className={cn("h-3.5 w-3.5", config.className)} />
                {config.label}
              </div>
            )
          })}
        </div>

        {/* Changelog timeline */}
        <div className="space-y-16">
          {CHANGELOG.map((entry, i) => (
            <VersionBlock key={entry.version} entry={entry} isLatest={i === 0} />
          ))}
        </div>

        {/* Footer */}
        <div className="mt-20 border-t pt-8 text-center text-xs text-muted-foreground space-y-1">
          <p>{APP_NAME} · Gestión financiera familiar para el mercado argentino</p>
          <p>Next.js · React · Supabase · Tailwind CSS</p>
        </div>
      </main>
    </div>
  )
}

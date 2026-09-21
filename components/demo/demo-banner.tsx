import { DEMO_ACCOUNT_EMAIL } from "@/lib/demo"

/**
 * Says plainly that the data is invented and that anything the visitor adds is
 * temporary. Both halves matter: without the first, a reader may think they are
 * looking at someone's real finances; without the second, work disappearing on
 * the next reset reads as a bug.
 */
export function DemoBanner() {
  return (
    <div className="border-b border-border bg-muted/60 px-4 py-2 text-center">
      <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-muted-foreground">
        Modo demo · Los datos son ficticios · Lo que cargues con{" "}
        <span className="text-foreground">{DEMO_ACCOUNT_EMAIL}</span> se borra periódicamente
      </p>
    </div>
  )
}

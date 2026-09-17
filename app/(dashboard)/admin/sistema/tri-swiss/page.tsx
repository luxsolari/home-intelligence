"use client"

import { Check, CircleAlert, Landmark } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const sampleRows = [
  { label: "Ingreso registrado", amount: "+ $ 125.000,00", kind: "INGRESO" },
  { label: "Compra mensual", amount: "− $ 42.500,00", kind: "GASTO" },
  { label: "Reserva programada", amount: "→ $ 18.000,00", kind: "TRANSFERENCIA" },
]

export default function TriSwissSamplePage() {
  return (
    // Vive dentro del layout de administración, que ya aporta encabezado de
    // página y superficie, así que acá no se repite ninguno de los dos.
    <div className="space-y-10">
      <header className="border border-foreground bg-card p-6">
        <p className="tri-label">Referencia · Sistema visual</p>
        <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight">Tri-Swiss.</h2>
            <p className="mt-3 max-w-2xl text-base font-light text-muted-foreground">
              Muestra viva del sistema: color, tipografía, contraste y estados de los componentes compartidos, sobre la aplicación real. Sirve de referencia al agregar o revisar un componente.
            </p>
          </div>
          <div className="grid grid-cols-3 border border-border">
            <span className="h-3 w-16 bg-foreground" aria-label="Tinta" />
            <span className="h-3 w-16 bg-primary" aria-label="Rojo suizo" />
            <span className="h-3 w-16 bg-highlight" aria-label="Turquesa pastel" />
          </div>
        </div>
      </header>

      <section className="space-y-5">
        <h2 className="tri-section-heading">01 — Tipografía</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="rounded-none shadow-none">
            <CardHeader>
              <p className="tri-label">Display · Space Mono</p>
              <CardTitle className="font-display text-2xl">Posición financiera</CardTitle>
              <CardDescription>Los títulos usan la voz editorial compacta.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="font-mono text-3xl font-bold tabular-nums">US$ 13.448,11</p>
              <p className="mt-2 text-sm text-muted-foreground">Las cifras usan Space Mono y numerales tabulares.</p>
            </CardContent>
          </Card>
          <Card className="rounded-none shadow-none">
            <CardHeader>
              <p className="tri-label">Editorial · Zilla Slab</p>
              <CardTitle className="font-display text-2xl">Una voz separada</CardTitle>
            </CardHeader>
            <CardContent>
              <blockquote className="font-serif text-xl leading-relaxed">
                La tipografía editorial acompaña una explicación extensa; nunca reemplaza cifras, etiquetas ni controles.
              </blockquote>
              <p className="tri-annotation mt-3">Anotación estructural en mono cursiva.</p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="tri-section-heading">02 — Color y superficies</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border border-border bg-background p-4">
            <p className="tri-label">Fondo</p>
            <p className="mt-6 font-mono text-sm">Tinta / crema</p>
          </div>
          <div className="border border-border bg-card p-4">
            <p className="tri-label">Superficie</p>
            <p className="mt-6 font-mono text-sm">Paso de elevación</p>
          </div>
          <div className="border border-primary bg-primary/5 p-4">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Énfasis</p>
            <p className="mt-6 font-mono text-sm">Rojo con función</p>
          </div>
          <div className="border border-highlight bg-highlight/10 p-4">
            <p className="tri-label">Florecimiento</p>
            <p className="mt-6 font-mono text-sm">Turquesa sin estado</p>
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="tri-section-heading">03 — Controles y foco</h2>
        <Card className="rounded-none shadow-none">
          <CardContent className="grid gap-8 pt-6 lg:grid-cols-2">
            <div className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="sample-name" className="tri-label">Descripción</Label>
                <Input id="sample-name" defaultValue="Compra mensual" className="rounded-none shadow-none focus-visible:ring-2" />
              </div>
              <label className="flex items-center gap-3 text-sm">
                <Checkbox defaultChecked aria-label="Incluir en el balance" />
                Incluir en el balance
              </label>
              <div className="flex flex-wrap gap-2">
                <Button>Guardar</Button>
                <Button variant="outline">Secundaria</Button>
                <Button variant="ghost">Discreta</Button>
                <Button variant="destructive">Eliminar</Button>
                <Button disabled>Desactivada</Button>
              </div>
            </div>
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge>Señal</Badge>
                <Badge variant="outline">Contorno</Badge>
                <Badge variant="secondary">Metadato</Badge>
                <Badge variant="destructive">Alerta</Badge>
              </div>
              <div className="flex items-start gap-3 border border-primary bg-primary/5 p-4">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Atención</p>
                  <p className="mt-1 text-sm text-muted-foreground">El rojo comunica una acción o condición real.</p>
                </div>
              </div>
              <Dialog>
                <DialogTrigger asChild><Button variant="outline">Abrir diálogo</Button></DialogTrigger>
                <DialogContent className="rounded-none shadow-none">
                  <DialogHeader>
                    <DialogTitle className="font-display">Confirmar movimiento</DialogTitle>
                    <DialogDescription>Una superficie modal para comprobar contraste, foco y jerarquía.</DialogDescription>
                  </DialogHeader>
                </DialogContent>
              </Dialog>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-5">
        <h2 className="tri-section-heading">04 — Datos densos</h2>
        <div className="border border-border dark:border-border/50">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Movimiento</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Monto</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sampleRows.map((row) => (
                <TableRow key={row.label}>
                  <TableCell>{row.label}</TableCell>
                  <TableCell><Badge variant="outline">{row.kind}</Badge></TableCell>
                  <TableCell className="text-right font-mono font-bold tabular-nums">{row.amount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center gap-3 bg-highlight/10 p-4">
          <span className="flex size-8 items-center justify-center bg-highlight text-highlight-foreground">
            <Landmark className="size-4" />
          </span>
          <p className="text-sm"><strong>Turquesa removible:</strong> acompaña la composición, pero no cambia el significado del dato.</p>
          <Check className="ml-auto size-4 text-foreground" />
        </div>
      </section>
    </div>
  )
}

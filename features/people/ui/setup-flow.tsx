"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Plus, Trash2, Loader2, ArrowLeft, ArrowRight, Check } from "lucide-react"
import { HomeIntelligenceMark } from "@/components/identity"
import { ThemeToggle } from "@/components/providers/preferences"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/text-fields"
import { Label } from "@/components/ui/choice-controls"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/pickers"
import { createFirstAdmin, completeSetup } from "@/features/people/registration"
import { APP_VERSION } from "@/lib/changelog"
import { COMMON_TIMEZONES } from "@/lib/constants"
import { DEFAULT_TIMEZONE } from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import type { AccountType, CurrencyType } from "@/lib/types"

const ERROR_MESSAGES: Record<string, string> = {
  datos: "Revisá los datos: falta algo o el formato no es válido.",
  cuenta: "No se pudo crear la cuenta. ¿Ese email ya está registrado?",
}

export function FirstAdminForm({ errorCode }: { errorCode: string | null }) {
  const errorMessage = errorCode ? ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.cuenta : null

  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6 lg:p-10">
      <section className="grid w-full max-w-5xl overflow-hidden border bg-card/95 text-card-foreground backdrop-blur-sm lg:min-h-[36rem] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col justify-between gap-8 border-b bg-background/80 p-7 sm:p-10 lg:border-r lg:border-b-0 lg:p-12">
          <HomeIntelligenceMark className="size-16 sm:size-20" />

          <div className="space-y-5">
            <h1 className="font-mono text-4xl leading-[0.94] font-bold tracking-[-0.06em] uppercase sm:text-5xl">
              <span className="block">Home</span>
              <span className="block text-primary">Intelligence</span>
            </h1>
            <p className="max-w-xs font-sans text-base leading-relaxed text-muted-foreground sm:text-lg">
              Todavía no hay ninguna cuenta. La primera que crees administra la casa.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex shrink-0 items-center gap-3 font-mono text-[0.65rem] tracking-[0.2em] text-muted-foreground uppercase">
              <span>00 — Primer arranque</span>
              <span aria-hidden="true" className="h-px w-5 bg-border/40" />
              <span>v{APP_VERSION}</span>
            </div>
            <ThemeToggle compact />
          </div>
        </div>

        <div className="flex flex-col justify-center bg-card p-7 sm:p-10 lg:p-12">
          <div className="mb-8 space-y-2">
            <p className="font-mono text-[0.65rem] tracking-[0.2em] text-primary uppercase">
              Configuración inicial
            </p>
            <h2 className="font-mono text-2xl font-bold tracking-tight">Cuenta de administrador</h2>
            <p className="font-sans text-sm text-muted-foreground">
              Después de esto, el resto de las cuentas se crean sólo por invitación.
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mb-6 border border-destructive/50 bg-destructive/10 p-3 font-sans text-sm text-destructive"
            >
              <span className="mb-1 block font-mono text-[0.6rem] tracking-[0.2em] uppercase">
                No se pudo continuar
              </span>
              {errorMessage}
            </div>
          ) : null}

          <form className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="full_name">Nombre completo</Label>
              <Input id="full_name" name="full_name" type="text" placeholder="Juan Perez" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" placeholder="tu@email.com" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input id="password" name="password" type="password" required minLength={6} />
              <p className="font-sans text-xs text-muted-foreground">Mínimo 6 caracteres</p>
            </div>

            <Button formAction={createFirstAdmin} className="w-full">
              Crear cuenta de administrador
            </Button>
          </form>
        </div>
      </section>
    </main>
  )
}

const ACCOUNT_TYPES: { value: Extract<AccountType, "cash" | "bank" | "digital_wallet" | "credit_card" | "savings" | "investment">; label: string }[] = [
  { value: "cash", label: "Efectivo" },
  { value: "bank", label: "Banco" },
  { value: "digital_wallet", label: "Billetera digital" },
  { value: "savings", label: "Ahorros" },
  { value: "credit_card", label: "Tarjeta de crédito" },
  { value: "investment", label: "Inversiones" },
]

interface DraftAccount {
  id: number
  name: string
  type: (typeof ACCOUNT_TYPES)[number]["value"]
  currency: CurrencyType
  initialBalance: string
}

let nextDraftId = 1
function emptyAccount(): DraftAccount {
  nextDraftId += 1
  return { id: nextDraftId, name: "", type: "bank", currency: "ARS", initialBalance: "0" }
}

export function SetupWizard({ adminName }: { adminName: string }) {
  const router = useRouter()
  const [step, setStep] = useState<1 | 2>(1)
  const [householdName, setHouseholdName] = useState("")
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE)
  const [accounts, setAccounts] = useState<DraftAccount[]>([emptyAccount()])
  const [saving, setSaving] = useState(false)

  const firstName = adminName.trim().split(" ")[0]

  const updateAccount = (id: number, patch: Partial<DraftAccount>) => {
    setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }

  const handleFinish = async () => {
    setSaving(true)

    // Blank rows are treated as "I didn't want this one" rather than an error:
    // the accounts step is optional and cuentas can be added later.
    const filled = accounts.filter((a) => a.name.trim().length > 0)

    const result = await completeSetup({
      householdName: householdName.trim(),
      timezone,
      accounts: filled.map((a) => ({
        name: a.name.trim(),
        type: a.type,
        currency: a.currency,
        initialBalance: Number(a.initialBalance) || 0,
      })),
    })

    setSaving(false)

    if (!result.success) {
      toast({ title: result.error ?? "No se pudo completar la configuración", variant: "destructive" })
      return
    }

    toast({ title: "¡Listo! Tu hogar está configurado.", variant: "success" })
    router.push("/")
    router.refresh()
  }

  const canContinue = householdName.trim().length > 0

  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6 lg:p-10">
      <section className="w-full max-w-2xl space-y-6 border bg-card p-6 text-card-foreground sm:p-10">
        <div className="space-y-2">
          <div className="flex items-center gap-3 font-mono text-[0.65rem] tracking-[0.2em] text-muted-foreground uppercase">
            <span>0{step} — Paso {step} de 2</span>
            <span aria-hidden="true" className="h-px w-5 bg-border/40" />
            <span>Configuración inicial</span>
          </div>
          <h1 className="font-mono text-2xl font-bold tracking-tight">
            {step === 1 ? `Bienvenido${firstName ? `, ${firstName}` : ""}` : "Tus primeras cuentas"}
          </h1>
          <p className="font-sans text-sm text-muted-foreground leading-relaxed">
            {step === 1
              ? "Contanos cómo se llama el hogar y en qué zona horaria vive. Podés cambiarlo después."
              : "Agregá las cuentas con las que arrancás. Si preferís, saltealo y cargalas más tarde."}
          </p>
        </div>

        {step === 1 ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="household-name">Nombre del hogar</Label>
              <Input
                id="household-name"
                value={householdName}
                onChange={(e) => setHouseholdName(e.target.value)}
                placeholder="Casa Solari"
                maxLength={80}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="household-timezone">Zona horaria</Label>
              <Select value={timezone} onValueChange={setTimezone}>
                <SelectTrigger id="household-timezone" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMMON_TIMEZONES.map((tz) => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Define con qué día se registran los movimientos.
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <Button onClick={() => setStep(2)} disabled={!canContinue}>
                Continuar
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-3">
              {accounts.map((account) => (
                <div
                  key={account.id}
                  className="grid grid-cols-1 gap-3 border p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="space-y-2 sm:col-span-4">
                    <Label htmlFor={`acc-name-${account.id}`} className="text-xs">
                      Nombre
                    </Label>
                    <Input
                      id={`acc-name-${account.id}`}
                      value={account.name}
                      onChange={(e) => updateAccount(account.id, { name: e.target.value })}
                      placeholder="Cuenta sueldo"
                      maxLength={100}
                    />
                  </div>

                  <div className="space-y-2 sm:col-span-3">
                    <Label htmlFor={`acc-type-${account.id}`} className="text-xs">
                      Tipo
                    </Label>
                    <Select
                      value={account.type}
                      onValueChange={(v) =>
                        updateAccount(account.id, { type: v as DraftAccount["type"] })
                      }
                    >
                      <SelectTrigger id={`acc-type-${account.id}`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACCOUNT_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor={`acc-cur-${account.id}`} className="text-xs">
                      Moneda
                    </Label>
                    <Select
                      value={account.currency}
                      onValueChange={(v) =>
                        updateAccount(account.id, { currency: v as CurrencyType })
                      }
                    >
                      <SelectTrigger id={`acc-cur-${account.id}`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ARS">ARS</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor={`acc-bal-${account.id}`} className="text-xs">
                      Saldo inicial
                    </Label>
                    <Input
                      id={`acc-bal-${account.id}`}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      value={account.initialBalance}
                      onChange={(e) => updateAccount(account.id, { initialBalance: e.target.value })}
                    />
                  </div>

                  <div className="sm:col-span-1 sm:flex sm:justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar ${account.name || "esta cuenta"}`}
                      onClick={() =>
                        setAccounts((prev) =>
                          prev.length === 1 ? [emptyAccount()] : prev.filter((a) => a.id !== account.id),
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {accounts.length < 10 ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setAccounts((prev) => [...prev, emptyAccount()])}
              >
                <Plus className="mr-2 h-4 w-4" />
                Agregar otra cuenta
              </Button>
            ) : null}

            <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-between">
              <Button variant="ghost" onClick={() => setStep(1)} disabled={saving}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Volver
              </Button>
              <Button pending={saving} onClick={handleFinish} disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Guardando…
                  </>
                ) : (
                  <>
                    <Check className="mr-2 h-4 w-4" />
                    Finalizar
                  </>
                )}
              </Button>
            </div>

            <p className="text-center font-sans text-xs text-muted-foreground">
              Las cuentas sin nombre se ignoran.
            </p>
          </div>
        )}
      </section>
    </main>
  )
}

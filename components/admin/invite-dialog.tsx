"use client"

import { useState } from "react"
import { toast } from "@/lib/toast"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { UserPlus, Loader2 } from "lucide-react"
import { createInvite } from "@/lib/actions/invites"
import { OneTimeSecretPanel } from "./one-time-secret-panel"
import type { InviteRole } from "@/lib/types"

const EXPIRY_OPTIONS = [
  { value: "1", label: "1 día" },
  { value: "7", label: "7 días" },
  { value: "30", label: "30 días" },
]

export function InviteDialog() {
  const [open, setOpen] = useState(false)
  const [selectedRole, setSelectedRole] = useState<InviteRole>("member")
  const [email, setEmail] = useState("")
  const [expiresInDays, setExpiresInDays] = useState("7")
  const [creating, setCreating] = useState(false)
  const [code, setCode] = useState<string | null>(null)

  const resetForm = () => {
    setSelectedRole("member")
    setEmail("")
    setExpiresInDays("7")
    setCode(null)
    setCreating(false)
  }

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    // The code is shown once and never again, so clear it on close rather than
    // leaving it sitting in component state.
    if (!next) resetForm()
  }

  const handleCreate = async () => {
    setCreating(true)
    const trimmedEmail = email.trim()

    const result = await createInvite({
      role: selectedRole,
      email: trimmedEmail,
      expiresInDays: Number(expiresInDays),
    })

    setCreating(false)

    if (!result.success || !result.code) {
      toast({ title: result.error ?? "No se pudo crear la invitación", variant: "destructive" })
      return
    }

    setCode(result.code)
  }


  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <UserPlus className="mr-2 h-4 w-4" />
          Invitar usuario
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{code ? "Invitación creada" : "Invitar nuevo usuario"}</DialogTitle>
          <DialogDescription>
            {code
              ? "Pasale este código a la persona que querés invitar."
              : "Se genera un código de un solo uso. El rol queda fijado en la invitación."}
          </DialogDescription>
        </DialogHeader>

        {code ? (
          <div className="space-y-4 py-2">
            <OneTimeSecretPanel secret={code} />

            <Button variant="ghost" className="w-full" onClick={resetForm}>
              Crear otra invitación
            </Button>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <RadioGroup
              value={selectedRole}
              onValueChange={(v) => setSelectedRole(v as InviteRole)}
              className="space-y-2"
            >
              <div className="flex items-start gap-3 border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
                <RadioGroupItem value="member" id="role-member" className="mt-0.5" />
                <Label htmlFor="role-member" className="cursor-pointer space-y-1">
                  <p className="font-semibold text-income">Miembro</p>
                  <p className="text-xs text-muted-foreground font-normal leading-relaxed">
                    Puede crear y editar sus propios registros. Las eliminaciones requieren aprobación del admin. Puede agregar categorías.
                  </p>
                </Label>
              </div>

              <div className="flex items-start gap-3 border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
                <RadioGroupItem value="viewer" id="role-viewer" className="mt-0.5" />
                <Label htmlFor="role-viewer" className="cursor-pointer space-y-1">
                  <p className="font-semibold">Espectador</p>
                  <p className="text-xs text-muted-foreground font-normal leading-relaxed">
                    Solo lectura. No puede crear ni modificar datos.
                  </p>
                </Label>
              </div>
            </RadioGroup>

            <div className="space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="persona@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground leading-relaxed">
                El código sólo sirve para esta dirección, y es con la que se va a crear la cuenta.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-expiry">Vence en</Label>
              <Select value={expiresInDays} onValueChange={setExpiresInDays}>
                <SelectTrigger id="invite-expiry" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPIRY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button pending={creating}
              className="w-full"
              onClick={handleCreate}
              disabled={creating || email.trim().length === 0}
            >
              {creating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generando…
                </>
              ) : (
                "Generar invitación"
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

"use client"

import { useState } from "react"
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
import { Label } from "@/components/ui/label"
import { UserPlus, Copy, Check } from "lucide-react"
import type { UserRole } from "@/lib/types"

type InviteRole = Extract<UserRole, "member" | "viewer">

export function InviteDialog() {
  const [open, setOpen] = useState(false)
  const [selectedRole, setSelectedRole] = useState<InviteRole>("member")
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    const link = `${window.location.origin}/auth/sign-up?initial_role=${selectedRole}`
    navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => {
      setCopied(false)
    }, 2500)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <UserPlus className="mr-2 h-4 w-4" />
          Invitar usuario
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invitar nuevo usuario</DialogTitle>
          <DialogDescription>
            Elegí el rol que tendrá el usuario al registrarse con este link.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <RadioGroup
            value={selectedRole}
            onValueChange={(v) => setSelectedRole(v as InviteRole)}
            className="space-y-2"
          >
            <div className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
              <RadioGroupItem value="member" id="role-member" className="mt-0.5" />
              <Label htmlFor="role-member" className="cursor-pointer space-y-1">
                <p className="font-semibold text-income">Miembro</p>
                <p className="text-xs text-muted-foreground font-normal leading-relaxed">
                  Puede crear y editar sus propios registros. Las eliminaciones requieren aprobación del admin. Puede agregar categorías.
                </p>
              </Label>
            </div>

            <div className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
              <RadioGroupItem value="viewer" id="role-viewer" className="mt-0.5" />
              <Label htmlFor="role-viewer" className="cursor-pointer space-y-1">
                <p className="font-semibold">Espectador</p>
                <p className="text-xs text-muted-foreground font-normal leading-relaxed">
                  Solo lectura. No puede crear ni modificar datos.
                </p>
              </Label>
            </div>
          </RadioGroup>

          <Button className="w-full" onClick={handleCopy} variant={copied ? "outline" : "default"}>
            {copied ? (
              <>
                <Check className="mr-2 h-4 w-4 text-income" />
                ¡Link copiado!
              </>
            ) : (
              <>
                <Copy className="mr-2 h-4 w-4" />
                Copiar link de invitación
              </>
            )}
          </Button>

          <p className="text-center text-xs text-muted-foreground">
            El link lleva al formulario de registro con el rol preseleccionado.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

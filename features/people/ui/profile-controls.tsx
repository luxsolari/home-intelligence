"use client"

import { useCallback, useState, useTransition } from "react"
import Cropper, { type Area } from "react-easy-crop"
import { ZoomIn, KeyRound, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label, Slider } from "@/components/ui/choice-controls"
import { Card } from "@/components/ui/display"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/text-fields"
import { changePassword } from "@/features/people/profiles"
import { isDemoMode } from "@/lib/demo"
import { toast } from "@/lib/toast"

// Avatar crop and upload preparation
const OUTPUT_SIZE = 400

async function getCroppedBlob(imageSrc: string, pixelCrop: Area): Promise<File> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image()
    img.addEventListener("load", () => resolve(img))
    img.addEventListener("error", reject)
    img.src = imageSrc
  })

  const canvas = document.createElement("canvas")
  canvas.width = OUTPUT_SIZE
  canvas.height = OUTPUT_SIZE
  const ctx = canvas.getContext("2d")!

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    OUTPUT_SIZE,
    OUTPUT_SIZE,
  )

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(new File([blob], "avatar.jpg", { type: "image/jpeg" }))
      else reject(new Error("Canvas vacío"))
    }, "image/jpeg", 0.9)
  })
}

interface AvatarCropDialogProps {
  imageSrc: string
  open: boolean
  onClose: () => void
  onConfirm: (file: File, previewUrl: string) => void
}

export function AvatarCropDialog({ imageSrc, open, onClose, onConfirm }: AvatarCropDialogProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  const handleCropComplete = useCallback((_: Area, pixels: Area) => {
    setCroppedAreaPixels(pixels)
  }, [])

  const handleConfirm = async () => {
    if (!croppedAreaPixels) return
    setIsProcessing(true)
    try {
      const file = await getCroppedBlob(imageSrc, croppedAreaPixels)
      const url = URL.createObjectURL(file)
      onConfirm(file, url)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose()
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Recortar foto de perfil</DialogTitle>
          <DialogDescription>Ajustá el encuadre y el nivel de zoom antes de guardar la imagen.</DialogDescription>
        </DialogHeader>

        {/* Crop area */}
        <div className="relative h-72 w-full overflow-hidden bg-black">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={1}
            cropShape="round"
            showGrid={false}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={handleCropComplete}
          />
        </div>

        {/* Zoom slider */}
        <div className="flex items-center gap-3 px-1">
          <ZoomIn className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Slider
            min={1}
            max={3}
            step={0.01}
            value={[zoom]}
            onValueChange={([v]) => setZoom(v)}
            className="flex-1"
          />
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={isProcessing}>
            Cancelar
          </Button>
          <Button pending={isProcessing} onClick={handleConfirm} disabled={isProcessing}>
            Usar esta foto
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Password change
export function ChangePasswordCard() {
  // The trigger on auth.users in supabase/demo/01-restrict-demo-account.sql is
  // what blocks this; the note below only keeps a visitor from filling in a form
  // that cannot succeed. Unlike the avatar control in profile-form.tsx, the card
  // stays visible with an explanation rather than disappearing -- it is a whole
  // card rather than a button inside one, and a visitor is better told why than
  // left wondering where the feature went.
  const demo = isDemoMode()
  const [isPending, startTransition] = useTransition()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")

  const mismatch = confirm.length > 0 && next !== confirm
  const tooShort = next.length > 0 && next.length < 6
  const canSubmit = current.length > 0 && next.length >= 6 && next === confirm && !isPending

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    startTransition(async () => {
      const result = await changePassword(current, next)
      if (result.success) {
        setCurrent("")
        setNext("")
        setConfirm("")
        toast({ title: "Contraseña actualizada", description: "Tu contraseña fue cambiada correctamente" })
      } else {
        toast({ title: "Error al cambiar contraseña", description: result.error, variant: "destructive" })
      }
    })
  }

  if (demo) {
    return (
      <Card className="p-6">
        <h3 className="mb-4 font-semibold">Cambiar contraseña</h3>
        <p className="text-sm text-muted-foreground">
          Las cuentas de demostración no pueden cambiar su contraseña: sus credenciales son públicas
          y compartidas por todas las personas que visitan la demo.
        </p>
      </Card>
    )
  }

  return (
    <Card className="p-6">
      <h3 className="mb-4 font-semibold">Cambiar contraseña</h3>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="current-password">Contraseña actual</Label>
          <Input
            id="current-password"
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            disabled={isPending}
            autoComplete="current-password"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-password">Nueva contraseña</Label>
          <Input
            id="new-password"
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            disabled={isPending}
            autoComplete="new-password"
            aria-invalid={tooShort}
          />
          {tooShort && (
            <p className="text-xs text-destructive">La contraseña debe tener al menos 6 caracteres</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirmar nueva contraseña</Label>
          <Input
            id="confirm-password"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={isPending}
            autoComplete="new-password"
            aria-invalid={mismatch}
          />
          {mismatch && (
            <p className="text-xs text-destructive">Las contraseñas no coinciden</p>
          )}
        </div>

        <Button pending={isPending} type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Guardando...
            </>
          ) : (
            <>
              <KeyRound className="mr-2 h-4 w-4" />
              Cambiar contraseña
            </>
          )}
        </Button>
      </form>
    </Card>
  )
}

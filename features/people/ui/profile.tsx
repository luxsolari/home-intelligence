"use client"

import { useCallback, useRef, useState, useTransition } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import Cropper, { type Area } from "react-easy-crop"
import { Camera, KeyRound, Loader2, Palette, Save, X, ZoomIn } from "lucide-react"
import { Button, LoadingOverlay, Label, Input } from "@/components/ui/form-basics"
import { Slider } from "@/components/ui/selections"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Card, RoleBadge } from "@/components/ui/display"
import { changePassword, saveAvatarUrl, updateOwnProfile, type Profile } from "@/features/people/profiles"
import { isDemoMode, MIN_PASSWORD_LENGTH } from "@/lib/constants"
import { createClient } from "@/lib/supabase/client"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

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
  // SQL blocks demo credential changes; explain the disabled form here.
  const demo = isDemoMode()
  const [isPending, startTransition] = useTransition()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")

  const mismatch = confirm.length > 0 && next !== confirm
  const tooShort = next.length > 0 && next.length < MIN_PASSWORD_LENGTH
  const canSubmit = current.length > 0 && next.length >= MIN_PASSWORD_LENGTH && next === confirm && !isPending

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
            <p className="text-xs text-destructive">{`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`}</p>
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

const AVATAR_COLORS = [
  "#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16",
  "#22c55e", "#10b981", "#14b8a6", "#06b6d4", "#0ea5e9",
  "#3b82f6", "#6366f1", "#8b5cf6", "#a855f7", "#d946ef",
  "#ec4899", "#f43f5e",
]

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}


/** Converts an RGB pixel to HSL. All outputs are 0-360/0-100 ranges. */
function rgbToHsl(r: number, g: number, b: number) {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
  const delta = max - min
  const l = (max + min) / 2

  if (delta === 0) return { h: 0, s: 0, l: Math.round(l * 100) }

  const s = delta / (1 - Math.abs(2 * l - 1))

  let h = 0
  if (max === rn) h = ((gn - bn) / delta) % 6
  else if (max === gn) h = (bn - rn) / delta + 2
  else h = (rn - gn) / delta + 4
  h = Math.round(h * 60)
  if (h < 0) h += 360

  return { h, s: Math.round(s * 100), l: Math.round(l * 100) }
}

/** Exclude common skin hues when choosing an avatar badge color. */
function isSkinTone(h: number, s: number, l: number) {
  return h >= 8 && h <= 35 && s >= 12 && l >= 20 && l <= 85
}

/** Pick a dominant non-skin hue from a 60×60 sample; fall back to any hue. */
function extractDominantColor(file: File): Promise<string | null> {
  const BUCKETS = 36         // 10° per bucket
  const NON_SKIN_THRESHOLD = 0.08  // 8 % of pixels must be a non-skin hue to win
  const SIZE = 60

  return new Promise((resolve) => {
    const img = new window.Image()
    const url = URL.createObjectURL(file)

    img.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = SIZE
      canvas.height = SIZE
      const ctx = canvas.getContext("2d")!
      ctx.drawImage(img, 0, 0, SIZE, SIZE)
      const data = ctx.getImageData(0, 0, SIZE, SIZE).data
      URL.revokeObjectURL(url)

      const hueCounts   = new Array<number>(BUCKETS).fill(0)
      const skinCounts  = new Array<number>(BUCKETS).fill(0)
      let totalPixels = 0

      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3]
        if (alpha < 128) continue  // skip transparent

        const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3
        if (brightness < 20 || brightness > 240) continue  // skip near-black/white

        const { h, s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2])
        if (s < 8) continue  // skip near-grey pixels — they carry no hue signal

        const bucket = Math.floor(h / 10) % BUCKETS
        hueCounts[bucket]++
        if (isSkinTone(h, s, l)) skinCounts[bucket]++
        totalPixels++
      }

      if (totalPixels === 0) { resolve(null); return }

      // Build a "non-skin score" per bucket: pixels that are in that hue
      // but not classified as skin tone.
      const nonSkinCounts = hueCounts.map((c, i) => c - skinCounts[i])

      // Find the highest-scoring non-skin bucket.
      let bestNonSkinBucket = -1
      let bestNonSkinCount  = 0
      for (let i = 0; i < BUCKETS; i++) {
        if (nonSkinCounts[i] > bestNonSkinCount) {
          bestNonSkinCount  = nonSkinCounts[i]
          bestNonSkinBucket = i
        }
      }

      // Use the non-skin winner only if it's prominent enough.
      let winnerHue: number
      if (bestNonSkinBucket >= 0 && bestNonSkinCount / totalPixels >= NON_SKIN_THRESHOLD) {
        winnerHue = bestNonSkinBucket * 10 + 5  // midpoint of the winning bucket
      } else {
        // Fall back to the overall dominant hue (skin included).
        let bestBucket = 0
        for (let i = 1; i < BUCKETS; i++) {
          if (hueCounts[i] > hueCounts[bestBucket]) bestBucket = i
        }
        winnerHue = bestBucket * 10 + 5
      }

      // Convert the winning hue back to a vivid hex color so it can be stored
      // as avatar_color. Uses the standard CSS Color 4 HSL→RGB algorithm.
      // s and l are passed as percentages (0-100); we normalize to 0-1 fractions.
      const hslToHex = (h: number, sPct: number, lPct: number) => {
        const s = sPct / 100
        const l = lPct / 100
        const a = s * Math.min(l, 1 - l)
        const f = (n: number) => {
          const k = (n + h / 30) % 12
          const channel = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)
          return Math.round(255 * channel).toString(16).padStart(2, "0")
        }
        return `#${f(0)}${f(8)}${f(4)}`
      }

      resolve(hslToHex(winnerHue, 80, 50))
    }

    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}


interface ProfileFormProps {
  profile: Profile
  email: string
}

export function ProfileForm({ profile, email }: ProfileFormProps) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  // The storage policy in supabase/demo/01-restrict-demo-account.sql is what
  // actually blocks this; hiding the control keeps a visitor from hitting an
  // opaque RLS error on a button we never meant them to press.
  const avatarUploadDisabled = isDemoMode()
  const colorInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(profile.full_name)
  const [selectedColor, setSelectedColor] = useState(profile.avatar_color)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [cropOpen, setCropOpen] = useState(false)
  const [isSaving, startSaving] = useTransition()
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)

  const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"]
  const MAX_SIZE = 2 * 1024 * 1024

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ""

    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast({
        title: "Formato no soportado",
        description: `"${file.name}" no es un formato válido. Solo se aceptan imágenes JPG, PNG o WebP.`,
        variant: "destructive",
      })
      return
    }
    if (file.size > MAX_SIZE) {
      toast({
        title: "Archivo muy grande",
        description: `El archivo pesa ${(file.size / 1024 / 1024).toFixed(1)} MB. El máximo permitido es 2 MB.`,
        variant: "destructive",
      })
      return
    }

    const url = URL.createObjectURL(file)
    setCropSrc(url)
    setCropOpen(true)
  }

  const handleCropConfirm = (croppedFile: File, croppedPreviewUrl: string) => {
    setCropOpen(false)
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropSrc(null)
    setPendingFile(croppedFile)
    setPreviewUrl(croppedPreviewUrl)
    extractDominantColor(croppedFile).then((color) => { if (color) setSelectedColor(color) })
  }

  const handleCropClose = () => {
    setCropOpen(false)
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropSrc(null)
  }

  const handleRemovePhoto = () => {
    setPendingFile(null)
    setPreviewUrl(null)
    setAvatarUrl(null)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const handleSave = () => {
    startSaving(async () => {
      // 1. Upload avatar if there's a pending file
      if (pendingFile) {
        setIsUploadingAvatar(true)
        try {
          const supabase = createClient()
          const fileExt = pendingFile.name.split(".").pop()
          const filePath = `${profile.id}/avatar.${fileExt}`

          const { error: uploadError } = await supabase.storage
            .from("avatars")
            .upload(filePath, pendingFile, { upsert: true, contentType: pendingFile.type })

          if (uploadError) {
            toast({ title: "Error al subir foto", description: uploadError.message, variant: "destructive" })
            setIsUploadingAvatar(false)
            return
          }

          const { data: { publicUrl } } = supabase.storage.from("avatars").getPublicUrl(filePath)
          // Store with a cache-busting timestamp so the DB URL is always unique
          // after a replace. Every consumer (sidebar, re-mount) gets the fresh URL.
          const cacheBustedUrl = `${publicUrl}?t=${Date.now()}`
          const saveResult = await saveAvatarUrl(cacheBustedUrl)
          if (!saveResult.success) {
            toast({ title: "Error al guardar foto", description: saveResult.error, variant: "destructive" })
            setIsUploadingAvatar(false)
            return
          }
          setAvatarUrl(cacheBustedUrl)
          setPendingFile(null)
          setPreviewUrl(null)
        } finally {
          setIsUploadingAvatar(false)
        }
      } else if (avatarUrl === null && profile.avatar_url) {
        // User removed their existing avatar — persist the removal
        setIsUploadingAvatar(true)
        try {
          const saveResult = await saveAvatarUrl(null)
          if (!saveResult.success) {
            toast({ title: "Error al quitar foto", description: saveResult.error, variant: "destructive" })
            setIsUploadingAvatar(false)
            return
          }
        } finally {
          setIsUploadingAvatar(false)
        }
      }

      // 2. Save profile data
      const result = await updateOwnProfile({ full_name: name, avatar_color: selectedColor })
      if (result.success) {
        router.refresh()
        toast({ title: "Perfil actualizado", description: "Tus datos se guardaron correctamente" })
      } else {
        toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
      }
    })
  }

  const displayAvatarUrl = previewUrl ?? avatarUrl
  const isBusy = isSaving || isUploadingAvatar

  return (
    <>
      {cropSrc && (
        <AvatarCropDialog
          imageSrc={cropSrc}
          open={cropOpen}
          onClose={handleCropClose}
          onConfirm={handleCropConfirm}
        />
      )}
    <div className="space-y-6">
      <LoadingOverlay active={isBusy} />
      {/* Avatar section */}
      <Card className="p-6">
        <h3 className="mb-4 font-semibold">Foto de perfil</h3>
        <div className="flex items-center gap-6">
          {/* Avatar preview */}
          <div className="relative">
            <div
              className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full text-2xl font-bold text-white"
              style={displayAvatarUrl ? undefined : { backgroundColor: selectedColor }}
            >
              {displayAvatarUrl ? (
                <Image src={displayAvatarUrl} alt={name} fill className="object-cover" sizes="80px" />
              ) : (
                getInitials(name)
              )}
            </div>
            {!avatarUploadDisabled && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isBusy}
                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-muted hover:bg-muted/80 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              {!avatarUploadDisabled && (
                <Button pending={isBusy}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isBusy}
                >
                  <Camera className="mr-2 h-4 w-4" />
                  {displayAvatarUrl ? "Cambiar foto" : "Subir foto"}
                </Button>
              )}
              {(previewUrl || avatarUrl) && (
                <Button pending={isBusy}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemovePhoto}
                  disabled={isBusy}
                  className="text-muted-foreground"
                >
                  <X className="mr-1 h-3.5 w-3.5" />
                  Quitar
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">JPG, PNG o WebP. Máximo 2 MB.</p>
            {previewUrl && (
              <p className="text-xs text-income font-medium">Nueva foto pendiente de guardar</p>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        {/* Color swatches + RGB picker (shown when no photo) */}
        {!displayAvatarUrl && (
          <div className="mt-4 space-y-2">
            <p className="text-xs text-muted-foreground">
              O elegí un color para tu avatar con iniciales:
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setSelectedColor(color)}
                  disabled={isBusy}
                  className={cn(
                    "h-7 w-7 rounded-full transition-transform hover:scale-110",
                    selectedColor === color && "ring-2 ring-foreground ring-offset-2 ring-offset-background scale-110",
                  )}
                  style={{ backgroundColor: color }}
                  title={color}
                />
              ))}
              {/* Free-form RGB picker */}
              <div className="relative h-7 w-7" title="Elegir color personalizado">
                <div
                  className={cn(
                    "h-7 w-7 rounded-full flex items-center justify-center transition-transform hover:scale-110",
                    !AVATAR_COLORS.includes(selectedColor) && "ring-2 ring-foreground ring-offset-2 ring-offset-background scale-110",
                  )}
                  style={{ backgroundColor: AVATAR_COLORS.includes(selectedColor) ? "#71717a" : selectedColor }}
                >
                  <Palette className="h-3.5 w-3.5 text-white/80 pointer-events-none" />
                </div>
                <input
                  ref={colorInputRef}
                  type="color"
                  value={selectedColor}
                  onChange={(e) => setSelectedColor(e.target.value)}
                  disabled={isBusy}
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer rounded-full disabled:cursor-not-allowed"
                />
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Profile info */}
      <Card className="p-6">
        <h3 className="mb-4 font-semibold">Información personal</h3>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="full_name">Nombre completo</Label>
            <Input
              id="full_name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isBusy}
              placeholder="Tu nombre"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              value={email}
              disabled
              className="bg-muted/50 text-muted-foreground"
            />
            <p className="text-xs text-muted-foreground">
              El email no se puede cambiar desde aquí.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Rol</Label>
            <div className="flex items-center gap-2">
              <RoleBadge role={profile.role} size="md" showIcon />
              <p className="text-xs text-muted-foreground">
                Contactá a un administrador para cambiar tu rol.
              </p>
            </div>
          </div>
        </div>
      </Card>

      <Button pending={isBusy}
        onClick={handleSave}
        disabled={isBusy || (!name.trim())}
        className="w-full sm:w-auto"
      >
        {isBusy ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Guardando...
          </>
        ) : (
          <>
            <Save className="mr-2 h-4 w-4" />
            Guardar cambios
          </>
        )}
      </Button>
    </div>
    </>
  )
}

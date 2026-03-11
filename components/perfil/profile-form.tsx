"use client"

import { useState, useRef, useTransition } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { useToast } from "@/hooks/use-toast"
import { updateOwnProfile, saveAvatarUrl } from "@/lib/actions/profiles"
import { createClient } from "@/lib/supabase/client"
import { RoleBadge } from "@/components/ui/role-badge"
import { AvatarCropDialog } from "@/components/perfil/avatar-crop-dialog"
import { LoadingOverlay } from "@/components/ui/loading-overlay"
import { Camera, Loader2, Palette, Save, X } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Profile } from "@/lib/actions/profiles"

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

function extractDominantColor(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new window.Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = 50
      canvas.height = 50
      const ctx = canvas.getContext("2d")!
      ctx.drawImage(img, 0, 0, 50, 50)
      const data = ctx.getImageData(0, 0, 50, 50).data
      URL.revokeObjectURL(url)

      let r = 0, g = 0, b = 0, count = 0
      for (let i = 0; i < data.length; i += 4) {
        const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3
        if (brightness > 30 && brightness < 230 && data[i + 3] > 128) {
          r += data[i]; g += data[i + 1]; b += data[i + 2]; count++
        }
      }

      if (count === 0) { resolve(null); return }
      r = Math.round(r / count)
      g = Math.round(g / count)
      b = Math.round(b / count)

      // Return the raw average color — no palette snapping, full RGB spectrum supported.
      const toHex = (v: number) => v.toString(16).padStart(2, "0")
      resolve(`#${toHex(r)}${toHex(g)}${toHex(b)}`)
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
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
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
    <div className="relative space-y-6">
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
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isBusy}
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-muted hover:bg-muted/80 transition-colors"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isBusy}
              >
                <Camera className="mr-2 h-4 w-4" />
                {displayAvatarUrl ? "Cambiar foto" : "Subir foto"}
              </Button>
              {(previewUrl || avatarUrl) && (
                <Button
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

      <Button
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

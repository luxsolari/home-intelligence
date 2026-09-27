"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Bell,
  CreditCard,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Tag,
  TrendingDown,
  Users,
} from "lucide-react"
import { Badge, Card, RoleBadge, UserAvatarBadge } from "@/components/ui/display"
import { Button, Input, Label, LoadingOverlay } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@/components/ui/selections"
import type { Profile } from "@/features/people/profiles"
import { deleteMemberPermission, upsertMemberPermission, upsertMultipleSettings } from "@/features/settings/actions"
import { SettingsCategories } from "@/features/settings/ui/settings-categories"
import {
  addDaysToDateTime,
  combineDateOnlyAndTimeToISOString,
  daysUntilDateTime,
  normalizeDateOnly,
} from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import type { Category, EditMode, MemberPermission, OthersAdminEditMode } from "@/lib/types"
import { formatDateCompactAR } from "@/lib/utils"

const SECTIONS = [
  { key: "veraz", label: "Veraz", icon: ShieldCheck },
  { key: "categories", label: "Categorias", icon: Tag },
  { key: "notifications", label: "Notificaciones", icon: Bell },
  { key: "usuarios", label: "Directorio", icon: Users },
] as const

type SectionKey = (typeof SECTIONS)[number]["key"]

interface SettingsClientProps {
  settings: Record<string, string>
  categories: Category[]
  usageCounts: Record<string, number>
  profiles: Profile[]
  currentUserId: string
  isAdmin: boolean
}

export function SettingsClient({ settings, categories, usageCounts, profiles, currentUserId, isAdmin }: SettingsClientProps) {
  const [active, setActive] = useState<SectionKey>("veraz")

  return (
    <div className="flex min-w-0 flex-col gap-6 md:flex-row">
      {/* Vertical tabs (desktop) */}
      <nav className="hidden w-48 shrink-0 md:block">
        <div className="sticky top-6 border-l border-border">
          {SECTIONS.map((section) => {
            const Icon = section.icon
            const isActive = active === section.key
            return (
              <button
                key={section.key}
                type="button"
                onClick={() => setActive(section.key)}
                className={`flex w-full items-center gap-3 border-l-2 px-3 py-2 text-left font-mono text-xs uppercase tracking-[0.12em] transition-colors ${
                  isActive
                    ? "-ml-px border-primary bg-muted font-semibold text-foreground"
                    : "-ml-px border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {section.label}
              </button>
            )
          })}
        </div>
      </nav>

      {/* Horizontal tabs (mobile) */}
      <div className="w-full md:hidden">
        <div className="-mx-6 mb-6 overflow-x-auto border-b px-6">
          <div className="flex gap-1">
            {SECTIONS.map((section) => {
              const Icon = section.icon
              const isActive = active === section.key
              return (
                <button
                  key={section.key}
                  type="button"
                  onClick={() => setActive(section.key)}
                  className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 font-mono text-xs uppercase tracking-[0.12em] transition-colors ${
                    isActive
                      ? "border-primary font-semibold text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {section.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <Card className="hidden min-w-0 flex-1 p-6 md:block">
        {active === "veraz" && <SettingsVeraz settings={settings} />}
        {active === "categories" && <SettingsCategories categories={categories} usageCounts={usageCounts} currentUserId={currentUserId} isAdmin={isAdmin} profiles={profiles} />}
        {active === "notifications" && <SettingsNotifications settings={settings} />}
        {active === "usuarios" && <SettingsUsuarios profiles={profiles} currentUserId={currentUserId} />}
      </Card>

      {/* Mobile content (no card wrapper) */}
      <div className="min-w-0 flex-1 md:hidden">
        {active === "veraz" && <SettingsVeraz settings={settings} />}
        {active === "categories" && <SettingsCategories categories={categories} usageCounts={usageCounts} currentUserId={currentUserId} isAdmin={isAdmin} profiles={profiles} />}
        {active === "notifications" && <SettingsNotifications settings={settings} />}
        {active === "usuarios" && <SettingsUsuarios profiles={profiles} currentUserId={currentUserId} />}
      </div>
    </div>
  )
}

// Veraz schedule
interface SettingsVerazProps {
  settings: Record<string, string>
}

const DEFAULT_LAST_VERAZ = ""
const DEFAULT_VERAZ_INTERVAL = "90"

export function SettingsVeraz({ settings }: SettingsVerazProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [lastDate, setLastDate] = useState(normalizeDateOnly(settings.ultimo_veraz || DEFAULT_LAST_VERAZ))
  const [interval, setInterval] = useState(settings.veraz_interval_days || DEFAULT_VERAZ_INTERVAL)

  const lastCheckIso = combineDateOnlyAndTimeToISOString(lastDate, "00:00")
  const nextCheckDate = lastCheckIso ? addDaysToDateTime(lastCheckIso, parseInt(interval, 10)) : null
  const daysUntil = nextCheckDate ? daysUntilDateTime(nextCheckDate.toISOString()) : null

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    const lastCheckValue = combineDateOnlyAndTimeToISOString(lastDate, "00:00") || ""
    await upsertMultipleSettings([
      { key: "ultimo_veraz", value: lastCheckValue },
      { key: "veraz_interval_days", value: interval },
    ])
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setLastDate(DEFAULT_LAST_VERAZ)
    setInterval(DEFAULT_VERAZ_INTERVAL)
    await upsertMultipleSettings([
      { key: "ultimo_veraz", value: DEFAULT_LAST_VERAZ },
      { key: "veraz_interval_days", value: DEFAULT_VERAZ_INTERVAL },
    ])
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-display text-lg font-semibold">Veraz</h3>
        <p className="text-sm text-muted-foreground">Configuracion del recordatorio de chequeo gratuito de Veraz</p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="last-veraz">Fecha ultimo chequeo</Label>
          <Input
            id="last-veraz"
            type="date"
            value={lastDate}
            onChange={(e) => setLastDate(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="veraz-interval">Intervalo de recordatorio</Label>
          <Select value={interval} onValueChange={setInterval}>
            <SelectTrigger id="veraz-interval">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="30">Cada 30 dias</SelectItem>
              <SelectItem value="60">Cada 60 dias</SelectItem>
              <SelectItem value="90">Cada 90 dias (recomendado)</SelectItem>
              <SelectItem value="180">Cada 180 dias</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Frecuencia del recordatorio en la campana de notificaciones</p>
        </div>

        {nextCheckDate && (
          <Card className={`p-4 ${daysUntil !== null && daysUntil <= 0 ? "border-expense bg-expense/5" : daysUntil !== null && daysUntil <= 14 ? "border-primary/40 bg-primary/5" : ""}`}>
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">
                  Proximo chequeo: {formatDateCompactAR(nextCheckDate)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {daysUntil !== null && daysUntil <= 0
                    ? "Ya disponible - consulta gratis habilitada"
                    : `Faltan ${daysUntil} dias`}
                </p>
              </div>
            </div>
          </Card>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button pending={saving} className="w-full sm:w-auto" type="button" variant="outline" onClick={handleResetDefaults} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button pending={saving} className="w-full sm:w-auto" onClick={handleSave} disabled={saving || resetDone}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>
    </div>
  )
}

// Notification preferences
interface SettingsNotificationsProps {
  settings: Record<string, string>
}

const NOTIFICATION_TYPES = [
  {
    key: "notify_veraz",
    label: "Veraz proximo/vencido",
    description: "Alerta cuando se acerca tu chequeo gratuito de Veraz",
    icon: ShieldCheck,
  },
  {
    key: "notify_subscriptions",
    label: "Suscripciones por renovar",
    description: "Alerta antes de que se renueven tus suscripciones",
    icon: CreditCard,
  },
  {
    key: "notify_rates",
    label: "Cotizaciones desactualizadas",
    description: "Alerta cuando las cotizaciones tienen mas de 2 dias sin actualizar",
    icon: RefreshCw,
  },
  {
    key: "notify_balance",
    label: "Balance mensual negativo",
    description: "Alerta cuando gastas mas de lo que ingresas",
    icon: TrendingDown,
  },
]

const DEFAULT_BALANCE_THRESHOLD = "0"
const DEFAULT_SUBSCRIPTION_ALERT_DAYS = "7"

export function SettingsNotifications({ settings }: SettingsNotificationsProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)

  const [toggles, setToggles] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    NOTIFICATION_TYPES.forEach((nt) => {
      initial[nt.key] = settings[nt.key] !== "false"
    })
    return initial
  })

  const [balanceThreshold, setBalanceThreshold] = useState(settings.balance_alert_threshold || DEFAULT_BALANCE_THRESHOLD)
  const [subDays, setSubDays] = useState(settings.subscription_alert_days || DEFAULT_SUBSCRIPTION_ALERT_DAYS)

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    const entries = [
      ...Object.entries(toggles).map(([key, value]) => ({ key, value: value ? "true" : "false" })),
      { key: "balance_alert_threshold", value: balanceThreshold },
      { key: "subscription_alert_days", value: subDays },
    ]
    await upsertMultipleSettings(entries)
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    const defaultToggles = NOTIFICATION_TYPES.reduce<Record<string, boolean>>((acc, nt) => {
      acc[nt.key] = true
      return acc
    }, {})
    setToggles(defaultToggles)
    setBalanceThreshold(DEFAULT_BALANCE_THRESHOLD)
    setSubDays(DEFAULT_SUBSCRIPTION_ALERT_DAYS)
    const entries = [
      ...Object.entries(defaultToggles).map(([key, value]) => ({ key, value: value ? "true" : "false" })),
      { key: "balance_alert_threshold", value: DEFAULT_BALANCE_THRESHOLD },
      { key: "subscription_alert_days", value: DEFAULT_SUBSCRIPTION_ALERT_DAYS },
    ]
    await upsertMultipleSettings(entries)
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-display text-lg font-semibold">Notificaciones</h3>
        <p className="text-sm text-muted-foreground">Configura que alertas recibir en la campana de notificaciones</p>
      </div>

      <div className="space-y-1">
        {NOTIFICATION_TYPES.map((nt) => {
          const Icon = nt.icon
          return (
            <div key={nt.key} className="flex items-center justify-between border px-4 py-3">
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">{nt.label}</p>
                  <p className="text-xs text-muted-foreground">{nt.description}</p>
                </div>
              </div>
              <Switch
                checked={toggles[nt.key]}
                onCheckedChange={(checked) => setToggles((prev) => ({ ...prev, [nt.key]: checked }))}
              />
            </div>
          )
        })}
      </div>

      <div className="space-y-4 border bg-muted/30 p-4">
        <h4 className="tri-subheading">Umbrales</h4>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="balance-threshold">Umbral de balance negativo (ARS)</Label>
            <Input
              id="balance-threshold"
              type="number"
              value={balanceThreshold}
              onChange={(e) => setBalanceThreshold(e.target.value)}
              placeholder="0"
            />
            <p className="text-xs text-muted-foreground">Alerta cuando el balance baje de este monto. 0 = cualquier negativo.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sub-days">Dias de anticipacion (suscripciones)</Label>
            <Input
              id="sub-days"
              type="number"
              value={subDays}
              onChange={(e) => setSubDays(e.target.value)}
              placeholder="7"
            />
            <p className="text-xs text-muted-foreground">Cuantos dias antes alertar sobre renovaciones</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button pending={saving} className="w-full sm:w-auto" type="button" variant="outline" onClick={handleResetDefaults} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button pending={saving} className="w-full sm:w-auto" onClick={handleSave} disabled={saving || resetDone}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>
    </div>
  )
}

// Member directory
interface SettingsUsuariosProps {
  profiles: Profile[]
  currentUserId: string
}

export function SettingsUsuarios({ profiles, currentUserId }: SettingsUsuariosProps) {
  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState<string>("all")

  const filtered = useMemo(() => {
    return profiles.filter((p) => {
      const matchesSearch = p.full_name.toLowerCase().includes(search.toLowerCase())
      const matchesRole = roleFilter === "all" || p.role === roleFilter
      return matchesSearch && matchesRole
    })
  }, [profiles, search, roleFilter])

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-display text-lg font-semibold">Directorio</h3>
        <p className="text-sm text-muted-foreground">Miembros del hogar y sus roles</p>
      </div>

      {/* Role legend */}
      <div className="border bg-muted/20 p-4 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground mb-2">Permisos por rol</p>
        <p><span className="font-semibold text-expense">Admin</span> — acceso completo; gestiona usuarios, configuración y todos los datos</p>
        <p><span className="font-semibold text-income">Miembro</span> — crea y edita sus propios registros; las eliminaciones requieren aprobación</p>
        <p><span className="font-semibold text-foreground">Espectador</span> — solo lectura; no puede crear ni modificar datos</p>
      </div>

      {/* Search + filter */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Buscar usuario…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Rol" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los roles</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="member">Miembro</SelectItem>
            <SelectItem value="viewer">Espectador</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* User list */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-6">No hay usuarios que coincidan con la búsqueda.</p>
        ) : (
          filtered.map((profile) => {
            const isCurrentUser = profile.id === currentUserId
            return (
              <div key={profile.id} className="flex items-center justify-between border bg-card p-4">
                <div className="flex items-center gap-3">
                  <UserAvatarBadge
                    name={profile.full_name}
                    color={profile.avatar_color}
                    avatarUrl={profile.avatar_url}
                    size="lg"
                  />
                  <div>
                    <p className="font-medium">
                      {profile.full_name}{" "}
                      {isCurrentUser && <span className="text-muted-foreground">(Vos)</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Registrado el {formatDateCompactAR(profile.created_at)}
                    </p>
                  </div>
                </div>
                <RoleBadge role={profile.role} size="md" showIcon />
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

// Permission grid
const EDIT_MODE_LABELS: Record<EditMode, string> = {
  allow:   "Permitir",
  request: "Solicitar aprobación",
  block:   "Bloquear",
}

const RESOURCE_LABELS: Record<string, string> = {
  transaction:  "Transacciones",
  subscription: "Suscripciones",
  category:     "Categorías",
  account:      "Cuentas",
  asset:        "Activos",
}

const RESOURCE_TYPES = ["transaction", "subscription", "category", "account", "asset"] as const

interface SettingsPermissionsProps {
  permissions: MemberPermission[]
  profiles: Profile[]
}

type ResourceType = (typeof RESOURCE_TYPES)[number]
type PermField = "own" | "others_member" | "others_admin"

// Cada fila es su propia grilla dentro del scroller horizontal, así que las
// columnas sólo se alinean entre filas si todas resuelven el mismo ancho.
const PERM_GRID = "grid min-w-[50rem] grid-cols-[minmax(9rem,1fr)_12.5rem_12.5rem_12.5rem] items-center gap-x-3 px-4"

// ── Reusable mode selector ────────────────────────────────────────────────────

function ModeSelect({
  value,
  onChange,
  pending,
  adminOnly = false,
  placeholder,
}: {
  value: EditMode | ""
  onChange: (mode: EditMode | "reset") => void
  pending: boolean
  adminOnly?: boolean
  placeholder?: string
}) {
  const modes: EditMode[] = adminOnly ? ["request", "block"] : ["allow", "request", "block"]

  return (
    <div className="flex items-center gap-1">
      <span className="flex h-3 w-3 shrink-0 items-center justify-center">
        {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
      </span>
      <Select
        value={value || "__default__"}
        onValueChange={(v) => onChange(v === "__default__" ? "reset" : v as EditMode)}
      >
        <SelectTrigger className="h-7 w-full min-w-0 text-xs">
          <SelectValue placeholder={placeholder ?? "Usar global"} />
        </SelectTrigger>
        <SelectContent>
          {placeholder === undefined && (
            <SelectItem value="__default__" className="text-xs text-muted-foreground">
              Usar global
            </SelectItem>
          )}
          {modes.map((mode) => (
            <SelectItem key={mode} value={mode} className="text-xs">
              {EDIT_MODE_LABELS[mode]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

// ── Column header row ─────────────────────────────────────────────────────────

function PermissionGridHeader() {
  return (
    <div className={`${PERM_GRID} border-b bg-muted/40 py-2`}>
      <span className="text-xs font-medium text-muted-foreground" />
      <span className="text-center text-xs font-medium text-muted-foreground">Registros propios</span>
      <span className="text-center text-xs font-medium text-muted-foreground">De miembros</span>
      <span className="text-center text-xs font-medium text-muted-foreground">De administradores</span>
    </div>
  )
}

// ── Global permission row (one per resource type) ─────────────────────────────

function GlobalPermissionRow({
  resourceType,
  permissions,
  onSave,
}: {
  resourceType: ResourceType
  permissions: MemberPermission[]
  onSave: (field: PermField, mode: EditMode) => Promise<void>
}) {
  const row = permissions.find((p) => p.user_id === null && p.resource_type === resourceType)

  const [ownMode,    setOwnMode]    = useState<EditMode>(row?.edit_mode               ?? "request")
  const [memberMode, setMemberMode] = useState<EditMode>(row?.others_member_edit_mode ?? "request")
  const [adminMode,  setAdminMode]  = useState<EditMode>(row?.others_admin_edit_mode  ?? "block")

  const [pendingOwn,    startOwn]    = useTransition()
  const [pendingMember, startMember] = useTransition()
  const [pendingAdmin,  startAdmin]  = useTransition()

  const handleOwn    = (m: EditMode | "reset") => { if (m === "reset") return; setOwnMode(m);    startOwn(async ()    => onSave("own",           m)) }
  const handleMember = (m: EditMode | "reset") => { if (m === "reset") return; setMemberMode(m); startMember(async () => onSave("others_member", m)) }
  const handleAdmin  = (m: EditMode | "reset") => { if (m === "reset") return; setAdminMode(m);  startAdmin(async ()  => onSave("others_admin",  m)) }

  return (
    <div className={`${PERM_GRID} py-3`}>
      <span className="text-sm font-medium">{RESOURCE_LABELS[resourceType]}</span>
      <ModeSelect value={ownMode}    onChange={handleOwn}    pending={pendingOwn}    placeholder="Seleccionar" />
      <ModeSelect value={memberMode} onChange={handleMember} pending={pendingMember} placeholder="Seleccionar" />
      <ModeSelect value={adminMode}  onChange={handleAdmin}  pending={pendingAdmin}  placeholder="Seleccionar" adminOnly />
    </div>
  )
}

// ── Per-user permission row (one per resource type per user) ──────────────────

function UserPermissionRow({
  profile,
  resourceType,
  permissions,
  onSave,
  onReset,
}: {
  profile: Profile
  resourceType: ResourceType
  permissions: MemberPermission[]
  onSave: (field: PermField, mode: EditMode) => Promise<void>
  onReset: (field: PermField) => Promise<void>
}) {
  const perUser = permissions.find((p) => p.user_id === profile.id && p.resource_type === resourceType)
  const global  = permissions.find((p) => p.user_id === null       && p.resource_type === resourceType)

  const [ownMode,    setOwnMode]    = useState<EditMode | "">(perUser?.edit_mode               ?? "")
  const [memberMode, setMemberMode] = useState<EditMode | "">(perUser?.others_member_edit_mode ?? "")
  const [adminMode,  setAdminMode]  = useState<EditMode | "">(perUser?.others_admin_edit_mode  ?? "")

  const [pendingOwn,    startOwn]    = useTransition()
  const [pendingMember, startMember] = useTransition()
  const [pendingAdmin,  startAdmin]  = useTransition()

  const handle = (
    field: PermField,
    setter: (v: EditMode | "") => void,
    starter: (fn: () => Promise<void>) => void,
  ) => (m: EditMode | "reset") => {
    if (m === "reset") { setter(""); starter(async () => onReset(field)) }
    else               { setter(m);  starter(async () => onSave(field, m)) }
  }

  const globalOwn    = global?.edit_mode               ?? "request"
  const globalMember = global?.others_member_edit_mode ?? "request"
  const globalAdmin  = global?.others_admin_edit_mode  ?? "block"

  return (
    <div className={`${PERM_GRID} py-2`}>
      <span className="text-xs text-muted-foreground">{RESOURCE_LABELS[resourceType]}</span>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalOwn]})</span>}
        <ModeSelect value={ownMode}    onChange={handle("own",           setOwnMode,    startOwn)}    pending={pendingOwn} />
      </div>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalMember]})</span>}
        <ModeSelect value={memberMode} onChange={handle("others_member", setMemberMode, startMember)} pending={pendingMember} />
      </div>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalAdmin as OthersAdminEditMode]})</span>}
        <ModeSelect value={adminMode}  onChange={handle("others_admin",  setAdminMode,  startAdmin)}  pending={pendingAdmin} adminOnly />
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function SettingsPermissions({ permissions, profiles }: SettingsPermissionsProps) {

  const saveGlobal = async (resourceType: ResourceType, field: PermField, mode: EditMode) => {
    const result = await upsertMemberPermission(null, resourceType, field, mode)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const savePerUser = async (userId: string, resourceType: ResourceType, field: PermField, mode: EditMode) => {
    const result = await upsertMemberPermission(userId, resourceType, field, mode)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const resetPerUser = async (userId: string, resourceType: ResourceType) => {
    const result = await deleteMemberPermission(userId, resourceType)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const nonAdminProfiles = profiles.filter((p) => p.role !== "admin")

  return (
    <div className="space-y-8">
      {/* Globales */}
      <div>
        <h3 className="tri-section-heading mb-2">Valores globales</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Define el comportamiento predeterminado para todos los miembros sin excepción configurada.
        </p>
        <div className="border overflow-x-auto">
          <PermissionGridHeader />
          <div className="divide-y">
            {RESOURCE_TYPES.map((type) => (
              <GlobalPermissionRow
                key={type}
                resourceType={type}
                permissions={permissions}
                onSave={(field, mode) => saveGlobal(type, field, mode)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Por usuario */}
      <div>
        <h3 className="tri-section-heading mb-2">Excepciones por usuario</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Configura un comportamiento distinto al global para usuarios específicos.
          &quot;Usar global&quot; elimina la excepción del usuario.
        </p>
        {nonAdminProfiles.length === 0 ? (
          <div className="border bg-muted/20 p-6 text-center text-sm text-muted-foreground">
            No hay miembros para configurar excepciones.
          </div>
        ) : (
          <div className="border overflow-x-auto">
            {nonAdminProfiles.map((profile, idx) => (
              <div key={profile.id} className={idx > 0 ? "border-t" : ""}>
                <div className="flex items-center gap-2 px-4 pt-3 pb-1">
                  <div
                    className="h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                    style={{ backgroundColor: profile.avatar_color || "#6b7280" }}
                  >
                    {profile.full_name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                  <span className="text-sm font-medium">{profile.full_name}</span>
                  <Badge variant="outline" className="text-[10px] h-4">{profile.role}</Badge>
                </div>
                <PermissionGridHeader />
                <div className="divide-y">
                  {RESOURCE_TYPES.map((type) => (
                    <UserPermissionRow
                      key={type}
                      profile={profile}
                      resourceType={type}
                      permissions={permissions}
                      onSave={(field, mode) => savePerUser(profile.id, type, field, mode)}
                      onReset={() => resetPerUser(profile.id, type)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

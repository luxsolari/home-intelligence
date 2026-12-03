"use client"

import { useCallback, useEffect, useState, useTransition, type ComponentType } from "react"
import Link from "next/link"
import { withoutMovementCursor } from "@/lib/movement-navigation"
import { usePathname, useRouter } from "next/navigation"
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarClock,
  CalendarDays,
  Clock,
  CreditCard,
  DollarSign,
  Eye,
  EyeOff,
  FlaskConical,
  Inbox,
  Info,
  LayoutDashboard,
  LineChart,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  MoreVertical,
  Receipt,
  Settings,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  User,
  UserCircle,
  Users,
  Wallet,
  X,
} from "lucide-react"
import useSWR from "swr"
import { HomeIntelligenceMark, Badge, RoleBadge, UserAvatarBadge } from "@/components/ui/display"
import { ThemeToggle } from "@/components/providers/preferences"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/floating"
import { Button } from "@/components/ui/form-basics"
import { dismissRequestNotification, type AppNotification } from "@/features/dashboard/attention"
import { signOut, type Profile } from "@/features/people/profiles"
import { setDataScope } from "@/features/settings/actions"
import { APP_NAME, APP_VERSION } from "@/lib/changelog"
import { isDemoMode, type AppEnvironment } from "@/lib/constants"
import type { DataScope, UserRole } from "@/lib/types"
import { cn, formatDateCompactAR, getMetricBadgeStyle } from "@/lib/utils"

const fetcher = (url: string) => fetch(url).then((r) => r.json())

// The eyebrow names the domain; the title names the page content.
const ROUTE_LABELS = [
  { prefix: "/admin", index: "A", label: "Control" },
  { prefix: "/transacciones", index: "02", label: "Movimientos" },
  { prefix: "/proyecciones", index: "03", label: "Planificación" },
  { prefix: "/balance", index: "04", label: "Resultados" },
  { prefix: "/balances", index: "04", label: "Resultados" },
  { prefix: "/suscripciones", index: "05", label: "Servicios" },
  { prefix: "/cotizaciones", index: "06", label: "Mercado" },
  { prefix: "/cuentas", index: "07", label: "Liquidez" },
  { prefix: "/activos", index: "08", label: "Inversiones" },
  { prefix: "/solicitudes", index: "09", label: "Aprobaciones" },
  { prefix: "/configuracion", index: "10", label: "Preferencias" },
  { prefix: "/perfil", index: "11", label: "Personal" },
] as const

function getRouteLabel(pathname: string) {
  if (pathname === "/") return { index: "01", label: "Panorama" }
  return ROUTE_LABELS.find(({ prefix }) => pathname.startsWith(prefix)) ?? { index: "—", label: "Home Intelligence" }
}

interface HeaderProps {
  title: string
  subtitle?: string
  children?: React.ReactNode
}

function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

export function Header({ title, subtitle, children }: HeaderProps) {
  const pathname = usePathname()
  const routeLabel = getRouteLabel(pathname)
  const [privacyEnabled, setPrivacyEnabled] = useState(false)
  const today = new Date()
  const formattedDate = formatDateCompactAR(today)
  const weekNumber = getWeekNumber(today)

  useEffect(() => {
    const updateFromAttribute = () => {
      setPrivacyEnabled(document.documentElement.getAttribute("data-privacy-mode") === "on")
    }

    updateFromAttribute()

    const observer = new MutationObserver(updateFromAttribute)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-privacy-mode"],
    })

    return () => observer.disconnect()
  }, [])

  const { data } = useSWR<{ success: boolean; data: AppNotification[] }>(
    "/api/notifications",
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    },
  )

  const notifications = data?.success ? data.data : []

  return (
    <header className="shrink-0 border-b border-foreground bg-card px-4 py-4 dark:border-border/70 sm:px-6 lg:min-h-28 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="tri-label mb-1">{routeLabel.index} — {routeLabel.label}</p>
          <div className="flex items-center gap-2">
            <h1 className="truncate font-display text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
            {privacyEnabled && (
              <Badge className={cn("gap-1 text-[10px] uppercase tracking-wide", getMetricBadgeStyle())}>
                <ShieldAlert className="h-3 w-3" />
                Modo privado
              </Badge>
            )}
          </div>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
          <DashboardPrivacyToggle />
          <div className="hidden lg:block xl:hidden">
            <ThemeToggle compact />
          </div>
          <div className="hidden xl:block">
            <ThemeToggle />
          </div>
          <div className="hidden items-center gap-3 text-sm text-muted-foreground xl:flex">
            <CalendarDays className="h-4 w-4" />
            <span>{formattedDate}</span>
            <Badge className={cn("text-[10px] font-medium", getMetricBadgeStyle())}>Semana {weekNumber}</Badge>
          </div>
          <NotificationsPopover initialNotifications={notifications} />
        </div>
      </div>
      {children && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3 dark:border-border/55">
          {children}
        </div>
      )}
    </header>
  )
}

interface NotificationsPopoverProps {
  initialNotifications: AppNotification[]
}

const iconMap = {
  veraz: ShieldCheck,
  subscription: CreditCard,
  exchange: DollarSign,
  balance: TrendingDown,
  trial: FlaskConical,
  inbox: Inbox,
}

const typeStyles = {
  urgent: "border-l-expense bg-expense/5",
  warning: "border-l-primary bg-primary/5",
  info: "border-l-border bg-muted/10",
}

const dotStyles = {
  urgent: "bg-expense",
  warning: "bg-primary",
  info: "bg-muted-foreground",
}

function NotificationsPopover({ initialNotifications }: NotificationsPopoverProps) {
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set()
    try {
      const stored = sessionStorage.getItem("home_intelligence_dismissed_notifs")
      return stored ? new Set(JSON.parse(stored)) : new Set()
    } catch {
      return new Set()
    }
  })
  const [notifications] = useState(initialNotifications)
  const [, startTransition] = useTransition()

  const visibleNotifications = notifications.filter((n) => !dismissed.has(n.id))
  const count = visibleNotifications.length

  const persistDismiss = useCallback((notification: AppNotification) => {
    if (!notification.persistentDismiss) return
    const { requestId, requestType } = notification.persistentDismiss
    startTransition(async () => {
      await dismissRequestNotification(requestId, requestType)
    })
  }, [])

  const handleDismiss = useCallback(
    (notification: AppNotification) => {
      const newDismissed = new Set(dismissed)
      newDismissed.add(notification.id)
      setDismissed(newDismissed)
      try {
        sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...newDismissed]))
      } catch {
        // sessionStorage not available
      }
      persistDismiss(notification)
    },
    [dismissed, persistDismiss],
  )

  const handleDismissAll = useCallback(() => {
    const allIds = new Set(notifications.map((n) => n.id))
    setDismissed(allIds)
    try {
      sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...allIds]))
    } catch {
      // sessionStorage not available
    }
    // Only fire server action for notifications that need persistent dismiss
    for (const n of notifications) {
      if (n.persistentDismiss) persistDismiss(n)
    }
  }, [notifications, persistDismiss])

  const handleLinkClick = useCallback(
    (notification: AppNotification) => {
      setOpen(false)
      // Also dismiss persistently on click-through
      const newDismissed = new Set(dismissed)
      newDismissed.add(notification.id)
      setDismissed(newDismissed)
      try {
        sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...newDismissed]))
      } catch {}
      persistDismiss(notification)
    },
    [dismissed, persistDismiss],
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="h-4 w-4" />
          {count > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-expense text-[10px] font-medium text-expense-foreground">
              {count > 9 ? "9+" : count}
            </span>
          )}
          <span className="sr-only">
            {count > 0 ? `${count} notificaciones` : "Sin notificaciones"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" sideOffset={8}>
        {/* Header */}
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="font-display text-sm font-semibold">Notificaciones</h3>
          {count > 0 && (
            <button
              type="button"
              onClick={handleDismissAll}
              className="text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Descartar todas
            </button>
          )}
        </div>

        {/* Notifications list */}
        <div className="max-h-80 overflow-y-auto">
          {visibleNotifications.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <Bell className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">No hay notificaciones</p>
              <p className="text-xs text-muted-foreground/70">Todo en orden por ahora</p>
            </div>
          ) : (
            <>
              {/* Group label for request notifications */}
              {visibleNotifications.some((n) => n.persistentDismiss) && (
                <div className="border-b px-4 py-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Solicitudes
                </div>
              )}
            {visibleNotifications.map((notification) => {
              const Icon = iconMap[notification.icon] || AlertTriangle
              return (
                <div
                  key={notification.id}
                  className={cn(
                    "group relative border-b border-l-2 last:border-b-0",
                    typeStyles[notification.type],
                  )}
                >
                  <div className="flex items-start gap-3 px-4 py-3">
                    <div className="mt-0.5 flex-shrink-0">
                      <div className={cn("flex h-7 w-7 items-center justify-center rounded-full", dotStyles[notification.type] + "/15")}>
                        <Icon className={cn("h-3.5 w-3.5", {
                          "text-expense": notification.type === "urgent",
                          "text-primary": notification.type === "warning",
                          "text-muted-foreground": notification.type === "info",
                        })} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      {notification.href ? (
                        <Link
                          href={notification.href}
                          onClick={() => handleLinkClick(notification)}
                          className="block hover:underline"
                        >
                          <p className="text-sm font-medium leading-tight">{notification.title}</p>
                        </Link>
                      ) : (
                        <p className="text-sm font-medium leading-tight">{notification.title}</p>
                      )}
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {notification.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDismiss(notification)}
                      className="mt-0.5 flex-shrink-0 p-0.5 text-muted-foreground/50 opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span className="sr-only">Descartar</span>
                    </button>
                  </div>
                </div>
              )
            })}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

const STORAGE_KEY = "app_privacy_mode"

function DashboardPrivacyToggle() {
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === "undefined") return false
    return localStorage.getItem(STORAGE_KEY) === "on"
  })

  useEffect(() => {
    document.documentElement.setAttribute("data-privacy-mode", enabled ? "on" : "off")
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off")

    return () => {
      document.documentElement.removeAttribute("data-privacy-mode")
    }
  }, [enabled])

  return (
    <Button
      type="button"
      variant={enabled ? "secondary" : "outline"}
      size="sm"
      aria-pressed={enabled}
      onClick={() => setEnabled((current) => !current)}
      className="gap-2"
    >
      {enabled ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      <span className="hidden xl:inline">Privacidad</span>
    </Button>
  )
}

interface NavigationItem {
  name: string
  href: string
  icon: ComponentType<{ className?: string }>
}

const navigation: NavigationItem[] = [
  { name: "Resumen", href: "/", icon: LayoutDashboard },
  { name: "Transacciones", href: "/transacciones", icon: Receipt },
  { name: "Proyecciones", href: "/proyecciones", icon: CalendarClock },
  { name: "Balances", href: "/balances", icon: BarChart3 },
  { name: "Suscripciones", href: "/suscripciones", icon: CreditCard },
  { name: "Cotizaciones", href: "/cotizaciones", icon: DollarSign },
  { name: "Cuentas", href: "/cuentas", icon: Wallet },
  { name: "Activos", href: "/activos", icon: LineChart },
]

interface SidebarProps {
  profile: Profile
  scope: DataScope
  env: AppEnvironment
  /** The household's own name. Null until first-run setup has written it. */
  householdName: string | null
}

interface SidebarNavigationProps extends SidebarProps {
  onNavigate?: () => void
}

function isRouteActive(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
}

function NavigationLink({ item, pathname, onNavigate, active: activeOverride }: {
  item: NavigationItem
  pathname: string
  onNavigate?: () => void
  active?: boolean
}) {
  const active = activeOverride ?? isRouteActive(pathname, item.href)

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex min-h-10 items-center gap-3 border-l-2 px-4 py-2 text-sm transition-colors",
        active
          ? "border-primary bg-muted font-semibold text-foreground"
          : "border-transparent text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground",
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      <span>{item.name}</span>
    </Link>
  )
}


const BADGE_BASE = "shrink-0 border px-2 py-1 font-mono text-[0.6rem] uppercase tracking-[0.16em]"


const VERSION_BADGE = "border-border text-muted-foreground dark:border-border/70"

/** Preview can point at household production data; mark it prominently. */
const ENVIRONMENT_BADGES = {
  demo: { label: "Demo", className: "border-[#8a0303] bg-[#8a0303] font-bold text-white" },
  live: { label: "Live", className: "border-foreground bg-foreground font-bold text-background" },
  preview: { label: "Preview", className: "border-primary bg-primary font-bold text-primary-foreground" },
  local: { label: "Local", className: "border-dashed border-foreground/40 text-muted-foreground" },
} as const

function EnvironmentBadge({ env }: { env: AppEnvironment }) {
  // The demo deploys as a production Vercel environment, so without this it
  // labels itself "Live" — true of the deployment, misleading about the data.
  // Demo wins, and it is the one label worth shouting.
  const variant = isDemoMode()
    ? ENVIRONMENT_BADGES.demo
    : env === "production"
      ? ENVIRONMENT_BADGES.live
      : env === "preview"
        ? ENVIRONMENT_BADGES.preview
        : ENVIRONMENT_BADGES.local

  return <span className={cn(BADGE_BASE, variant.className)}>{variant.label}</span>
}

export function SidebarNavigation({
  profile,
  scope,
  env,
  householdName,
  onNavigate,
}: SidebarNavigationProps) {
  const pathname = usePathname()

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className={cn("border-b border-foreground px-5 py-5 dark:border-border/70", onNavigate && "pr-12")}>
        <Link href="/" onClick={onNavigate} className="flex min-w-0 items-center gap-3">
          <HomeIntelligenceMark className="h-11 w-11 shrink-0" />
          <span className="min-w-0 font-display text-[1.05rem] font-bold uppercase leading-[0.9] tracking-[-0.04em]">
            Home<br />
            <span className="text-primary">Intelligence</span>
          </span>
        </Link>
        <div className="mt-5 flex items-center gap-2" aria-hidden="true">
          <span className="h-px flex-1 bg-foreground/25" />
          <span className="h-1.5 w-8 bg-primary" />
          <span className="h-1.5 w-1.5 bg-highlight" />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <nav className="py-4" aria-label="Navegación principal">
          <p className="tri-label mb-2 px-5">01 — Principal</p>
          <div className="space-y-0.5 px-2">
            {navigation.map((item) => (
              <NavigationLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
            ))}
          </div>
        </nav>

        <div className="border-t border-border dark:border-border/55">
          <DataScopeToggle initialScope={scope} />
        </div>

        <nav className="border-t border-border py-4 dark:border-border/55" aria-label="Cuenta y administración">
          <p className="tri-label mb-2 px-5">02 — Gestión</p>
          <div className="space-y-0.5 px-2">
            {profile.role !== "viewer" && (
              <NavigationLink item={{ name: "Mis solicitudes", href: "/solicitudes", icon: Inbox }} pathname={pathname} onNavigate={onNavigate} />
            )}
            {profile.role === "admin" && (
              <NavigationLink
                item={{ name: "Administración", href: "/admin/solicitudes", icon: Shield }}
                pathname={pathname}
                onNavigate={onNavigate}
                active={pathname.startsWith("/admin")}
              />
            )}
            <NavigationLink item={{ name: "Configuración", href: "/configuracion", icon: Settings }} pathname={pathname} onNavigate={onNavigate} />
            <NavigationLink item={{ name: "Acerca de", href: "/about", icon: Info }} pathname={pathname} onNavigate={onNavigate} />
          </div>
        </nav>
      </div>

      <div className="space-y-2 border-t border-border px-5 py-3 dark:border-border/55">
        <p className="truncate font-mono text-[0.62rem] uppercase tracking-[0.14em] text-muted-foreground">
          {householdName ?? APP_NAME}
        </p>
        <div className="flex items-center gap-1.5">
          <span className={cn(BADGE_BASE, VERSION_BADGE)}>v{APP_VERSION}</span>
          <span className="font-mono text-[0.6rem] text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <EnvironmentBadge env={env} />
        </div>
      </div>

      <SidebarUser name={profile.full_name} role={profile.role} avatarColor={profile.avatar_color} avatarUrl={profile.avatar_url} />
    </div>
  )
}

export function Sidebar(props: SidebarProps) {
  return (
    <aside className="hidden h-screen w-64 shrink-0 border-r border-foreground bg-card dark:border-border/70 lg:block xl:w-72">
      <SidebarNavigation {...props} />
    </aside>
  )
}

interface DataScopeToggleProps {
  initialScope: DataScope
}

export function DataScopeToggle({ initialScope }: DataScopeToggleProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [scope, setScope] = useState<DataScope>(initialScope)

  const handleToggle = (newScope: DataScope) => {
    if (newScope === scope || isPending) return
    setScope(newScope) // optimistic update
    startTransition(async () => {
      await setDataScope(newScope)
      const target = withoutMovementCursor(window.location.pathname, window.location.search, window.location.hash)
      if (target) router.replace(target)
      else router.refresh()
    })
  }

  return (
    <div className="px-3 py-3">
      <p className="tri-label mb-2 px-1">Vista de datos</p>
      <div
        className={cn(
          "flex items-center border bg-muted/50 p-0.5 transition-opacity",
          isPending && "opacity-60",
        )}
      >
        <Button unstyled pending={isPending && scope === "all"}
          type="button"
          onClick={() => handleToggle("all")}
          disabled={isPending}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium transition-colors",
            scope === "all"
              ? "bg-background text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Users className="h-3 w-3" />
          General
        </Button>
        <Button unstyled pending={isPending && scope === "mine"}
          type="button"
          onClick={() => handleToggle("mine")}
          disabled={isPending}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium transition-colors",
            scope === "mine"
              ? "bg-background text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <User className="h-3 w-3" />
          Mis datos
        </Button>
      </div>
    </div>
  )
}

interface SidebarUserProps {
  name: string
  role: UserRole
  avatarColor: string
  avatarUrl?: string | null
}

export function SidebarUser({ name, role, avatarColor, avatarUrl }: SidebarUserProps) {
  const [signingOut, setSigningOut] = useState(false)
  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await signOut()
      window.location.href = "/auth/login"
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="border-t border-border px-3 py-4">
      <div className="flex items-center gap-3 border-l-2 border-primary bg-muted/50 px-3 py-2">
        <UserAvatarBadge name={name} color={avatarColor} avatarUrl={avatarUrl} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <RoleBadge role={role} size="sm" />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Abrir menú de usuario">
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href="/perfil" className="flex items-center gap-2">
                <UserCircle className="h-4 w-4" />
                Mi perfil
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={(event) => event.preventDefault()} onClick={handleSignOut} disabled={signingOut} aria-busy={signingOut} className="text-expense">
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}

export function MobileNavigation(props: SidebarProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-h-16 shrink-0 items-center justify-between border-b border-foreground bg-card px-4 dark:border-border/70 lg:hidden">
      <Link href="/" className="flex items-center gap-2.5">
        <HomeIntelligenceMark className="h-9 w-9" />
        <span className="hidden font-display text-sm font-bold uppercase leading-[0.9] tracking-[-0.03em] sm:inline">
          Home <span className="text-primary">Intelligence</span>
        </span>
      </Link>

      <div className="flex items-center gap-2">
        <ThemeToggle compact comfortable />
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon-lg" aria-label="Abrir navegación">
              <Menu className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[min(88vw,22rem)] gap-0 border-foreground bg-card p-0 shadow-none dark:border-border/70 sm:max-w-none">
            <SheetTitle className="sr-only">Navegación principal</SheetTitle>
            <SheetDescription className="sr-only">Accesos a las secciones de Home Intelligence.</SheetDescription>
            <SidebarNavigation {...props} onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
      </div>
    </div>
  )
}

// Navigation inside the administrator area
const ADMIN_TABS = [
  { key: "solicitudes", label: "Solicitudes", href: "/admin/solicitudes", icon: Clock },
  { key: "usuarios",    label: "Usuarios",    href: "/admin/usuarios",    icon: Users },
  { key: "permisos",    label: "Permisos",    href: "/admin/permisos",    icon: Lock },
  { key: "auditoria",   label: "Auditoría",   href: "/admin/auditoria",   icon: ListChecks },
  { key: "sistema",     label: "Sistema",     href: "/admin/sistema",     icon: Settings2 },
] as const

/** Prefer the longest matching admin route. */
function getActiveHref(pathname: string): string | null {
  const matches = ADMIN_TABS.map((tab) => tab.href).filter(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  )
  if (matches.length === 0) return null
  return matches.reduce((longest, href) => (href.length > longest.length ? href : longest))
}

export function AdminNav({ showAudit = false }: { showAudit?: boolean }) {
  const pathname = usePathname()
  const activeHref = getActiveHref(pathname)
  const tabs = ADMIN_TABS.filter((tab) => tab.key !== "auditoria" || showAudit)

  return (
    <>
      {/* Desktop: vertical sticky nav */}
      <nav className="hidden w-48 shrink-0 md:block">
        <div className="sticky top-6 border-l border-border">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeHref === tab.href
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={cn(
                  "-ml-px flex w-full items-center gap-3 border-l-2 px-3 py-2 font-mono text-xs uppercase tracking-[0.12em] transition-colors",
                  isActive
                    ? "border-primary bg-muted font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </Link>
            )
          })}
        </div>
      </nav>

      {/* Mobile: horizontal scrollable tabs */}
      <div className="-mx-6 overflow-x-auto border-b px-6 md:hidden">
        <div className="flex gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeHref === tab.href
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={cn(
                  "flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 font-mono text-xs uppercase tracking-[0.12em] transition-colors",
                  isActive
                    ? "border-foreground font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </Link>
            )
          })}
        </div>
      </div>
    </>
  )
}

"use client"

import { useState, useTransition, type ComponentType } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  BarChart3, CalendarClock, CreditCard, DollarSign, Inbox, Info,
  LayoutDashboard, LineChart, Receipt, Settings, Shield, Wallet,
  Users, User, UserX, LogOut, UserCircle, MoreVertical, Menu, Clock, Lock, Settings2,
} from "lucide-react"
import { HomeIntelligenceMark } from "@/components/identity"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/dialog"
import { ThemeToggle } from "@/components/providers/preferences"
import { UserAvatarBadge } from "@/components/ui/display"
import { RoleBadge } from "@/components/ui/display"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { signOut, type Profile } from "@/features/people/profiles"
import { setDataScope, setShowOrphanedRecords } from "@/features/settings/scope"
import { APP_NAME, APP_VERSION } from "@/lib/changelog"
import { isDemoMode } from "@/lib/demo"
import type { AppEnvironment } from "@/lib/constants"
import type { DataScope, UserRole } from "@/lib/types"
import { cn } from "@/lib/utils"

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
  showOrphaned: boolean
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

/**
 * The footer's two chips — build and environment — share this shape.
 *
 * They live at the foot of the sidebar rather than beside the wordmark, where
 * the badge used to sit: the masthead's two-line wordmark left no width for a
 * label of any length, so the badge crowded it. Down here it has its own row,
 * next to the version, which is the other answer to "which instance is this".
 */
const BADGE_BASE = "shrink-0 border px-2 py-1 font-mono text-[0.6rem] uppercase tracking-[0.16em]"

/** The quiet chip: the build number is information, not a warning. */
const VERSION_BADGE = "border-border text-muted-foreground dark:border-border/70"

/**
 * One shape for every environment, differing only in fill, and fill is the
 * warning.
 *
 * **Local** is the only one where nothing is at stake, so it is the only quiet
 * one. **Preview** is loud on purpose and not as a matter of taste: on the
 * Supabase hobby plan a preview deployment points at the *production* project,
 * so a throwaway branch build is reading and writing the household's real rows.
 * **Live** is solid but neutral — real data, and expected. **Demo** keeps the
 * darker red of its banner: invented data, on a public URL.
 *
 * The labels are deliberately short English words, the one place in this
 * Spanish UI where that holds: they are operational markers for whoever runs
 * the instance rather than household copy.
 */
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
  showOrphaned,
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
          {profile.role === "admin" && scope === "mine" && (
            <div className="px-3 pb-3">
              <OrphanedScopeToggle initialShow={showOrphaned} />
            </div>
          )}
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
      router.refresh()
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

interface OrphanedScopeToggleProps {
  initialShow: boolean
}

export function OrphanedScopeToggle({ initialShow }: OrphanedScopeToggleProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [show, setShow] = useState(initialShow)

  const handleToggle = () => {
    if (isPending) return
    const next = !show
    setShow(next) // optimistic update
    startTransition(async () => {
      await setShowOrphanedRecords(next)
      router.refresh()
    })
  }

  return (
    <Button unstyled pending={isPending}
      type="button"
      onClick={handleToggle}
      disabled={isPending}
      className={cn(
        "flex w-full items-center gap-2 border-l-2 px-3 py-2 text-xs font-medium transition-colors",
        show
          ? "border-primary bg-primary/10 text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground",
        isPending && "opacity-60",
      )}
    >
      <UserX className="h-3.5 w-3.5 shrink-0" />
      {show ? "Incl. usuarios eliminados" : "Excl. usuarios eliminados"}
    </Button>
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
  { key: "sistema",     label: "Sistema",     href: "/admin/sistema",     icon: Settings2 },
] as const

/**
 * La ruta activa es la coincidencia más larga, no la primera. Hoy ninguna
 * entrada es prefijo de otra, pero en cuanto una lo sea —una subruta de
 * `/admin/sistema`, por ejemplo— un `startsWith` suelto marcaría las dos a la
 * vez. Tres líneas que evitan ese error cuando reaparezca.
 */
function getActiveHref(pathname: string): string | null {
  const matches = ADMIN_TABS.map((tab) => tab.href).filter(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  )
  if (matches.length === 0) return null
  return matches.reduce((longest, href) => (href.length > longest.length ? href : longest))
}

export function AdminNav() {
  const pathname = usePathname()
  const activeHref = getActiveHref(pathname)

  return (
    <>
      {/* Desktop: vertical sticky nav */}
      <nav className="hidden w-48 shrink-0 md:block">
        <div className="sticky top-6 border-l border-border">
          {ADMIN_TABS.map((tab) => {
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
          {ADMIN_TABS.map((tab) => {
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

import * as React from "react"
import type { CSSProperties } from "react"
import Image from "next/image"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Eye, Shield, User } from "lucide-react"
import { buildSparklinePoints, isFlatSeries, SPARKLINE_VIEWBOX_WIDTH, cn, getUserBadgeStyle } from "@/lib/utils"
import type { UserRole } from "@/lib/types"

const badgeVariants = cva(
  'inline-flex items-center justify-center border px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.12em] shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] transition-colors overflow-hidden',
  {
    variants: {
      variant: {
        default:
          'border-transparent bg-foreground text-background [a&]:hover:bg-foreground/90',
        secondary:
          'border-transparent bg-transparent text-muted-foreground',
        destructive:
          'border-transparent bg-destructive text-destructive-foreground [a&]:hover:bg-destructive/90',
        outline:
          'border border-dashed border-foreground/50 bg-transparent text-foreground/80 [a&]:hover:border-foreground [a&]:hover:text-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<'span'> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'span'

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }

// Card sections
function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn(
        'bg-card text-card-foreground flex flex-col gap-6 rounded border py-6 dark:border-border/50',
        className,
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        '@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-6',
        className,
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-title"
      className={cn('leading-none font-semibold', className)}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        'col-start-2 row-span-2 row-start-1 self-start justify-self-end',
        className,
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-content"
      className={cn('px-6', className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-footer"
      className={cn('flex items-center px-6 [.border-t]:pt-6', className)}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}

// People and roles
interface RoleBadgeProps {
  role: UserRole
  size?: "sm" | "md"
  showIcon?: boolean
  className?: string
}

const ROLE_CONFIG: Record<UserRole, { label: string; colorClass: string; icon: React.ElementType }> = {
  admin: {
    label: "Administrador",
    colorClass: "bg-expense/20 text-expense border-expense/40 dark:bg-expense/25 dark:border-expense/45",
    icon: Shield,
  },
  member: {
    label: "Miembro",
    colorClass: "bg-income/20 text-income border-income/40 dark:bg-income/25 dark:border-income/45",
    icon: User,
  },
  viewer: {
    label: "Espectador",
    colorClass: "bg-muted text-muted-foreground border-border",
    icon: Eye,
  },
}

export function RoleBadge({ role, size = "sm", showIcon = false, className }: RoleBadgeProps) {
  const config = ROLE_CONFIG[role] ?? ROLE_CONFIG.viewer
  const Icon = config.icon

  const sizeClasses = {
    sm: "px-1.5 py-0.5 text-[10px]",
    md: "px-2 py-1 text-xs",
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border font-medium",
        config.colorClass,
        sizeClasses[size],
        className,
      )}
    >
      {showIcon && <Icon className="h-3 w-3" />}
      {config.label}
    </span>
  )
}

interface UserAvatarBadgeProps {
  name: string
  color?: string
  avatarUrl?: string | null
  size?: "sm" | "md" | "lg"
  className?: string
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

function hashStringToColor(str: string): string {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  const colors = [
    "#ef4444", // red
    "#f97316", // orange
    "#f59e0b", // amber
    "#84cc16", // lime
    "#10b981", // emerald
    "#14b8a6", // teal
    "#06b6d4", // cyan
    "#3b82f6", // blue
    "#6366f1", // indigo
    "#8b5cf6", // violet
    "#a855f7", // purple
    "#ec4899", // pink
  ]
  return colors[Math.abs(hash) % colors.length]
}

export function UserAvatarBadge({ name, color, avatarUrl, size = "md", className }: UserAvatarBadgeProps) {
  const initials = getInitials(name)
  const bgColor = color || hashStringToColor(name)

  const sizeClasses = {
    sm: "h-6 w-6 text-[10px]",
    md: "h-8 w-8 text-xs",
    lg: "h-10 w-10 text-sm",
  }

  if (avatarUrl) {
    return (
      <div
        className={cn("relative overflow-hidden rounded-full", sizeClasses[size], className)}
        title={name}
      >
        <Image src={avatarUrl} alt={name} fill className="object-cover" sizes="40px" />
      </div>
    )
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full font-medium text-white",
        sizeClasses[size],
        className,
      )}
      style={{ backgroundColor: bgColor }}
      title={name}
    >
      {initials}
    </div>
  )
}

interface SparklineChartProps {
  data: Array<{ value: number; date?: string }>
  /** Trazo del sparkline. Por defecto hereda el color de texto del contenedor. */
  color?: string
  height?: number
  /** Mantiene visible una serie plana en lugar de dejarla degenerada. */
  emphasizeVariation?: boolean
  /** Descripción para lectores de pantalla. Sin esto se arma una a partir de los datos. */
  label?: string
}

function formatValue(value: number): string {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(value)
}

/** Resumen en texto de la serie, para quien no puede ver el trazo. */
function describeSeries(values: number[]): string {
  const first = values[0]
  const last = values[values.length - 1]
  const min = Math.min(...values)
  const max = Math.max(...values)

  if (first === last) {
    return `Serie de ${values.length} valores, sin variación, en ${formatValue(last)}.`
  }

  const direction = last > first ? "en alza" : "en baja"
  const change = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0
  const changeText = first !== 0 ? `, ${change >= 0 ? "+" : ""}${change.toFixed(2)}%` : ""

  return (
    `Serie de ${values.length} valores ${direction}${changeText}. ` +
    `Desde ${formatValue(first)} hasta ${formatValue(last)}, ` +
    `entre ${formatValue(min)} y ${formatValue(max)}.`
  )
}

/** Straight segments preserve measured values; text describes the series. */
export function SparklineChart({
  data,
  color = "currentColor",
  height = 40,
  emphasizeVariation = false,
  label,
}: SparklineChartProps) {
  const values = (data ?? []).map((point) => point.value).filter(Number.isFinite)

  if (values.length === 0) {
    return (
      <div className="flex h-10 items-center justify-center text-[10px] text-muted-foreground">
        Sin datos
      </div>
    )
  }

  const isFlat = isFlatSeries(values)
  const points = buildSparklinePoints(values, height).map(
    (point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`,
  )

  // Con un solo punto no hay segmento que trazar; se estira para que se vea.
  const linePoints =
    points.length === 1
      ? [points[0], `${SPARKLINE_VIEWBOX_WIDTH},${points[0].split(",")[1]}`]
      : points

  return (
    <svg
      viewBox={`0 0 ${SPARKLINE_VIEWBOX_WIDTH} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      role="img"
      aria-label={label ?? describeSeries(values)}
      className="block overflow-visible"
    >
      <polyline
        points={linePoints.join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="square"
        strokeLinejoin="miter"
        vectorEffect="non-scaling-stroke"
        // `emphasizeVariation` sólo cambia el trato de la serie plana; con
        // rango real el mapeo min–max ya ocupa todo el alto disponible.
        opacity={isFlat && !emphasizeVariation ? 0.6 : 1}
      />
    </svg>
  )
}

interface HomeIntelligenceMarkProps {
  className?: string
}

export function HomeIntelligenceMark({ className }: HomeIntelligenceMarkProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 96"
      className={cn("text-foreground", className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="1" y="1" width="94" height="94" className="stroke-current" strokeWidth="2" />
      <path d="M8 48H88M48 8V88" className="stroke-muted-foreground/35" strokeWidth="1" />
      <path d="M22 20V76M22 48H50M50 20V76" className="stroke-current" strokeWidth="6" />
      <path d="M66 20H82M74 20V76M66 76H82" className="stroke-primary" strokeWidth="6" />
      <rect x="82" y="8" width="6" height="6" className="fill-primary" />
    </svg>
  )
}

/**
 * Identifies this household as fabricated. The published member may edit it;
 * the hourly baseline reset restores those changes.
 */
export function DemoBanner() {
  return (
    <div className="border-b-2 border-[#5c0202] bg-[#8a0303] px-4 py-3 text-center shadow-sm">
      <p className="font-mono text-xs font-bold tracking-[0.1em] text-white uppercase sm:text-sm">
        Modo demo — datos ficticios
      </p>
    </div>
  )
}

interface OwnerBadgeProps {
  creator?: { full_name: string; avatar_color: string | null } | null
  className?: string
}

/** Badge de propietario, mismo estilo que el resto de la app. */
export function OwnerBadge({ creator, className }: OwnerBadgeProps) {
  if (!creator) return null
  return (
    <Badge
      variant="outline"
      className={cn(
        "privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]",
        className,
      )}
      style={getUserBadgeStyle(creator.avatar_color ?? undefined) as CSSProperties}
    >
      {creator.full_name}
    </Badge>
  )
}

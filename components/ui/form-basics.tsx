"use client"

import * as React from "react"
import { useFormStatus } from "react-dom"
import * as LabelPrimitive from "@radix-ui/react-label"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-mono text-xs uppercase tracking-[0.2em] transition-colors disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: 'border border-foreground bg-foreground text-background hover:bg-foreground/90',
        destructive:
          'border border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline:
          'border border-foreground bg-background hover:bg-foreground hover:text-background',
        secondary:
          'border border-foreground bg-background text-foreground hover:bg-foreground hover:text-background',
        ghost:
          'text-muted-foreground hover:text-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2 has-[>svg]:px-3',
        sm: 'h-8 gap-1.5 px-3 has-[>svg]:px-2.5',
        lg: 'h-10 px-6 has-[>svg]:px-4',
        icon: 'size-9',
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  unstyled = false,
  pending = false,
  pendingLabel = 'Procesando…',
  onClick,
  disabled,
  children,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    unstyled?: boolean
    pending?: boolean
    pendingLabel?: string
  }) {
  const [clickPending, setClickPending] = React.useState(false)
  const clickLock = React.useRef(false)
  const formStatus = useFormStatus()
  const submitting = formStatus.pending && (props.type === 'submit' || Boolean(props.formAction))
  const busy = !asChild && (pending || clickPending || submitting)
  const Comp = asChild ? Slot : 'button'

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = (event) => {
    if (clickLock.current || pending || submitting) {
      event.preventDefault()
      return
    }

    const isSubmit = event.currentTarget.type === 'submit'
    const startedAt = performance.now()
    if (!isSubmit) {
      clickLock.current = true
      setClickPending(true)
    }

    const release = () => {
      if (isSubmit) return
      window.setTimeout(() => {
        clickLock.current = false
        setClickPending(false)
      }, Math.max(0, 450 - (performance.now() - startedAt)))
    }

    try {
      const result: unknown = onClick?.(event)
      if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
        void Promise.resolve(result).then(release, release)
      } else release()
    } catch (error) {
      release()
      throw error
    }
  }

  return (
    <Comp
      data-slot="button"
      data-feedback-managed={!asChild || undefined}
      className={cn(unstyled ? className : buttonVariants({ variant, size, className }), busy && 'relative')}
      onClick={asChild ? onClick : handleClick}
      disabled={asChild ? disabled : disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {busy ? (
        <>
          <span className="contents invisible" aria-hidden="true">{children}</span>
          <PendingIndicator label={pendingLabel} />
        </>
      ) : children}
    </Comp>
  )
}

export { Button, buttonVariants }

const FEEDBACK_MS = 450
const INTERACTIVE_SELECTOR = 'button, a[data-slot="button"], [role="button"], [role="menuitem"], [role="tab"], [role="option"]'

/** Short feedback for native and library buttons that do not own an async state. */
export function ButtonFeedback() {
  React.useEffect(() => {
    const locked = new WeakSet<HTMLElement>()

    const handleClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return

      const element = target.closest<HTMLElement>(INTERACTIVE_SELECTOR)
      if (!element) return
      if (element.dataset.feedbackManaged === "true" && !(element instanceof HTMLButtonElement && element.type === "submit")) return
      if (element instanceof HTMLButtonElement && element.disabled) return
      if (element.getAttribute("aria-disabled") === "true") return

      if (locked.has(element)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }

      locked.add(element)
      const priorBusy = element.getAttribute("aria-busy")
      const priorDisabled = element.getAttribute("aria-disabled")
      const priorLabel = element.getAttribute("aria-label")

      requestAnimationFrame(() => {
        if (!locked.has(element) || !element.isConnected) return
        if (element.getAttribute("aria-busy") === "true") return

        element.dataset.clickFeedback = "true"
        if (priorLabel === null) element.setAttribute("aria-label", "Procesando…")
        element.setAttribute("aria-busy", "true")
        element.setAttribute("aria-disabled", "true")
      })

      window.setTimeout(() => {
        locked.delete(element)
        delete element.dataset.clickFeedback
        if (priorLabel === null && element.getAttribute("aria-label") === "Procesando…") element.removeAttribute("aria-label")
        if (element.dataset.feedbackManaged === "true" && element instanceof HTMLButtonElement && element.disabled) return
        if (priorBusy === null) element.removeAttribute("aria-busy")
        else element.setAttribute("aria-busy", priorBusy)
        if (priorDisabled === null) element.removeAttribute("aria-disabled")
        else element.setAttribute("aria-disabled", priorDisabled)
      }, FEEDBACK_MS)
    }

    document.addEventListener("click", handleClick, true)
    return () => document.removeEventListener("click", handleClick, true)
  }, [])

  return null
}

// Loading and pending feedback
interface LoadingOverlayProps {
  active: boolean
  /** Short label shown next to the spinner. Defaults to "Guardando…" */
  label?: string
  className?: string
}


export function LoadingOverlay({ active, label = "Guardando…", className }: LoadingOverlayProps) {
  if (!active) return null
  return (
    <div
      className={cn(
        "fixed inset-0 z-[9999] flex items-center justify-center",
        "bg-background/50 backdrop-blur-sm",
        className,
      )}
    >
      <div className="flex items-center gap-3 border border-border bg-background/90 px-5 py-3.5">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">{label}</span>
      </div>
    </div>
  )
}

/** Visual-only spinner with an accessible pending label. */
export function PendingIndicator({ label = "Procesando…" }: { label?: string }) {
  return (
    <span className="absolute inset-0 flex items-center justify-center" role="status">
      <Loader2 className="size-4 animate-spin [animation-duration:650ms]" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-9 w-full min-w-0 border bg-transparent px-3 py-1 text-base transition-colors outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
        'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  )
}

export { Input }

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-16 w-full border bg-transparent px-3 py-2 text-base transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-40 md:text-sm',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }

// Labels for form controls

function Label({
  className,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        'flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

export { Label }

'use client'

import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { useFormStatus } from 'react-dom'

import { cn } from '@/lib/utils'
import { PendingIndicator } from '@/components/ui/pending-indicator'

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

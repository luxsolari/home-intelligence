"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Toaster as Sonner, toast as sonnerToast, type ExternalToast } from "sonner"

type ToastInput = ExternalToast & {
  title: ReactNode
  variant?: "destructive" | "success" | "info"
}

/** Single notification API for client components. */
export function toast({ title, variant, ...options }: ToastInput): string | number {
  if (variant === "destructive") return sonnerToast.error(title, options)
  if (variant === "success") return sonnerToast.success(title, options)
  if (variant === "info") return sonnerToast.info(title, options)
  return sonnerToast(title, options)
}

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const [theme, setTheme] = useState<"light" | "dark" | "system">("system")

  useEffect(() => {
    const root = document.documentElement
    const syncTheme = () => setTheme(root.classList.contains("dark") ? "dark" : "light")
    syncTheme()

    const observer = new MutationObserver(syncTheme)
    observer.observe(root, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:rounded-none group-[.toaster]:bg-card group-[.toaster]:text-foreground group-[.toaster]:border-foreground group-[.toaster]:shadow-none font-sans",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:rounded-none group-[.toast]:bg-primary group-[.toast]:font-mono group-[.toast]:text-xs group-[.toast]:uppercase group-[.toast]:tracking-[0.14em] group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:rounded-none group-[.toast]:border group-[.toast]:border-foreground group-[.toast]:bg-transparent group-[.toast]:font-mono group-[.toast]:text-xs group-[.toast]:uppercase group-[.toast]:tracking-[0.14em] group-[.toast]:text-foreground",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }

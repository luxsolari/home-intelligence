'use client'

import { useTheme } from 'next-themes'
import { Toaster as Sonner } from 'sonner'

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme()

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

"use client"

import type { ReactNode } from "react"
import { toast as sonnerToast, type ExternalToast } from "sonner"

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

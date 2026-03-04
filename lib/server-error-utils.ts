export function isDynamicServerUsageError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false

  const maybeError = error as { digest?: string; message?: string; description?: string }

  return (
    maybeError.digest === "DYNAMIC_SERVER_USAGE" ||
    (typeof maybeError.message === "string" && maybeError.message.includes("Dynamic server usage")) ||
    (typeof maybeError.description === "string" && maybeError.description.includes("Dynamic server usage"))
  )
}

export function logServerError(context: string, error: unknown) {
  if (isDynamicServerUsageError(error)) return
  console.error(context, error)
}

/**
 * Log errors only in development environments.
 * In production, silently swallow the error.
 * Useful for non-critical client-side errors that would clutter production logs.
 */
export function logClientError(context: string, error: unknown) {
  if (process.env.NODE_ENV === "development") {
    console.error(context, error)
  }
}

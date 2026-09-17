export function isDynamicServerUsageError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false

  const maybeError = error as { digest?: string; message?: string; description?: string }

  return (
    maybeError.digest === "DYNAMIC_SERVER_USAGE" ||
    (typeof maybeError.message === "string" && maybeError.message.includes("Dynamic server usage")) ||
    (typeof maybeError.description === "string" && maybeError.description.includes("Dynamic server usage"))
  )
}

/**
 * Un pedido sin sesión válida no es una falla del servidor.
 *
 * Supabase devuelve `AuthSessionMissingError` cuando visita alguien sin
 * autenticar, y `refresh_token_not_found` cuando la cookie quedó vieja. En los
 * dos casos la aplicación ya hace lo correcto —tratar a quien visita como
 * anónimo y mandarlo al login—, así que registrarlos como error sólo llena el
 * panel de Vercel y tapa los errores de verdad.
 */
export function isMissingAuthSessionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false

  const maybeError = error as { name?: string; code?: string }

  return (
    maybeError.name === "AuthSessionMissingError" ||
    maybeError.code === "refresh_token_not_found"
  )
}

export function logServerError(context: string, error: unknown) {
  if (isDynamicServerUsageError(error)) return
  if (isMissingAuthSessionError(error)) return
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

export function isDynamicServerUsageError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false

  const maybeError = error as { digest?: string; message?: string; description?: string }

  return (
    maybeError.digest === "DYNAMIC_SERVER_USAGE" ||
    (typeof maybeError.message === "string" && maybeError.message.includes("Dynamic server usage")) ||
    (typeof maybeError.description === "string" && maybeError.description.includes("Dynamic server usage"))
  )
}

/** Missing or expired sessions are expected anonymous requests. */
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

/** Log noncritical client errors only in development. */
export function logClientError(context: string, error: unknown) {
  if (process.env.NODE_ENV === "development") {
    console.error(context, error)
  }
}

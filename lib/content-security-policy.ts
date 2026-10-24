export function contentSecurityPolicy(nonce: string, supabaseUrl?: string, development = false): string {
  const origins: string[] = []
  if (supabaseUrl) {
    const url = new URL(supabaseUrl)
    origins.push(url.origin, `${url.protocol === "http:" ? "ws:" : "wss:"}//${url.host}`)
  }
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    `connect-src 'self' ${origins.join(" ")} https://vitals.vercel-insights.com`,
    `img-src 'self' data: blob: ${origins.filter((origin) => !origin.startsWith("ws")).join(" ")}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")
}

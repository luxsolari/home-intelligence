/** @type {import('next').NextConfig} */

// Headers that need no knowledge of the page's own scripts. A script-src policy
// would need a per-request nonce for the theme script and Next's inline
// hydration data, so it is not set here.
const securityHeaders = [
  // Forbid framing (clickjacking), plugins and base-URI or form-target hijacking.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
]

const nextConfig = {
  images: {
    unoptimized: true,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }]
  },
}

export default nextConfig

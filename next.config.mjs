/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      { source: "/balance-mensual", destination: "/balances?tab=mensual", permanent: false },
      { source: "/balance-anual", destination: "/balances?tab=anual", permanent: false },
    ]
  },
}

export default nextConfig

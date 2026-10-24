import type React from "react"
import type { Metadata } from "next"
import { headers } from "next/headers"

import { Analytics } from "@vercel/analytics/next"
import { ThemeProvider } from "@/components/providers/preferences"
import { Toaster as SonnerToaster } from "@/lib/toast"
import { ButtonFeedback } from "@/components/ui/form-basics"
import { Space_Grotesk, Space_Mono, Zilla_Slab } from "next/font/google"
import { VersionChecker, SiteBackdrop } from "@/components/layout/app-effects"
import { APP_VERSION } from "@/lib/changelog"
import "./globals.css"

const FAVICON_URLS = {
  light: `/icon-light-32x32.png?v=${APP_VERSION}`,
  dark: `/icon-dark-32x32.png?v=${APP_VERSION}`,
  svg: `/icon.svg?v=${APP_VERSION}`,
  apple: `/apple-icon.png?v=${APP_VERSION}`,
} as const

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-space-grotesk",
})

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
})

const zillaSlab = Zilla_Slab({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  style: ["normal", "italic"],
  variable: "--font-zilla-slab",
})

export const metadata: Metadata = {
  title: "Home Intelligence - Finanzas del Hogar",
  description: "App para gestionar las finanzas del hogar en varias monedas",
  icons: {
    icon: [
      {
        url: FAVICON_URLS.light,
        media: "(prefers-color-scheme: light)",
      },
      {
        url: FAVICON_URLS.dark,
        media: "(prefers-color-scheme: dark)",
      },
      {
        url: FAVICON_URLS.svg,
        type: "image/svg+xml",
      },
    ],
    apple: FAVICON_URLS.apple,
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("theme")||"system";var r=t==="system"?window.matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light":t;document.documentElement.classList.add(r)}catch(e){}})()`,
          }}
        />
      </head>
      <body className={`${spaceGrotesk.variable} ${spaceMono.variable} ${zillaSlab.variable} font-sans antialiased`}>
        <ThemeProvider>
          <ButtonFeedback />
          <SiteBackdrop />
          <div className="relative z-10 min-h-screen">{children}</div>
          <SonnerToaster />
          <Analytics />
          <VersionChecker initialVersion={APP_VERSION} />
        </ThemeProvider>
      </body>
    </html>
  )
}

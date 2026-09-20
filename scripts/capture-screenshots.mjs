/**
 * capture-screenshots.mjs
 *
 * Drives a real browser over a LOCAL instance and writes screenshots to
 * docs/images/. Meant to be run after `pnpm seed:demo`, so the captures show
 * the fabricated household rather than anyone's real finances.
 *
 * ── Usage ────────────────────────────────────────────────────────────────────
 *   npx playwright install chromium   # one time
 *   supabase start && supabase db reset
 *   pnpm seed:demo
 *   pnpm dev                          # in another terminal
 *   pnpm screenshots
 *
 * Flags:
 *   --theme=light|dark|both      default: both
 *   --viewport=desktop|mobile|both  default: both
 *   --url=http://localhost:3000  where the dev server is
 *   --email=… --password=…       override the demo credentials
 *   --only=dashboard,activos     capture a subset by name
 *   --scale=1|2                  device pixel ratio, default 1
 *
 * Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to use a browser that is already on the
 * machine instead of the one Playwright manages — useful in CI images and
 * sandboxes that ship Chromium at a build number Playwright did not pin.
 *
 * ── Why a script and not a manual pass ───────────────────────────────────────
 * Screenshots rot the moment the UI moves. Regenerating them has to be one
 * command or it will not happen, and hand-taken captures drift in viewport,
 * theme and scroll position in ways that look sloppy side by side.
 */

import fs from "node:fs"
import path from "node:path"
import { chromium } from "playwright"

const OUT_DIR = path.join(process.cwd(), "docs", "images")

const ROUTES = [
  { name: "dashboard", path: "/", wait: "Balance" },
  { name: "transacciones", path: "/transacciones" },
  { name: "balance-mensual", path: "/balance-mensual" },
  { name: "balance-anual", path: "/balance-anual" },
  { name: "cuentas", path: "/cuentas" },
  { name: "activos", path: "/activos" },
  { name: "suscripciones", path: "/suscripciones" },
  { name: "cotizaciones", path: "/cotizaciones" },
  { name: "proyecciones", path: "/proyecciones" },
  { name: "admin-usuarios", path: "/admin/usuarios" },
  { name: "configuracion", path: "/configuracion" },
]

const VIEWPORTS = {
  desktop: { width: 1440, height: 960 },
  mobile: { width: 390, height: 844 },
}

function arg(name, fallback) {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

const baseUrl = arg("url", "http://localhost:3000").replace(/\/$/, "")
const email = arg("email", "ana@ejemplo.com")
const password = arg("password", "demo-1234")
const themes = arg("theme", "both") === "both" ? ["light", "dark"] : [arg("theme", "both")]
const viewportNames = arg("viewport", "both") === "both" ? ["desktop", "mobile"] : [arg("viewport", "both")]
const only = arg("only", "")
// 1440px wide is already generous for a README embed, and 2x quadruples the
// bytes that land in git history on every regeneration. Opt into 2 for print.
const scale = Number(arg("scale", "1"))
const routes = only ? ROUTES.filter((route) => only.split(",").includes(route.name)) : ROUTES

if (!routes.length) fail(`No routes matched --only=${only}`)
if (!Number.isFinite(scale) || scale <= 0) fail(`--scale must be a positive number, got ${arg("scale", "1")}`)

/** The dev server must already be up; starting it here would hide its output. */
async function assertServerUp() {
  try {
    const response = await fetch(`${baseUrl}/auth/login`, { redirect: "manual" })
    if (response.status >= 500) fail(`${baseUrl} answered ${response.status}. Is the app healthy?`)
  } catch {
    fail(`Nothing is listening on ${baseUrl}. Start it with \`pnpm dev\` first.`)
  }
}

async function main() {
  await assertServerUp()
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined
  const browser = await chromium.launch(executablePath ? { executablePath } : {})
  let written = 0

  for (const viewportName of viewportNames) {
    const viewport = VIEWPORTS[viewportName]
    if (!viewport) fail(`Unknown viewport: ${viewportName}`)

    for (const theme of themes) {
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: scale,
        locale: "es-AR",
        timezoneId: "America/Argentina/Buenos_Aires",
        colorScheme: theme === "dark" ? "dark" : "light",
      })

      // Theme is localStorage-driven with an inline anti-FOUC script, and
      // privacy mode blurs every figure on the page — both have to be settled
      // before the first paint or the captures are wrong rather than merely ugly.
      await context.addInitScript(
        ([themeValue]) => {
          try {
            localStorage.setItem("theme", themeValue)
            localStorage.setItem("app_privacy_mode", "off")
          } catch {
            /* private mode — the defaults are already what we want */
          }
        },
        [theme],
      )

      const page = await context.newPage()

      await page.goto(`${baseUrl}/auth/login`, { waitUntil: "domcontentloaded" })
      await page.fill("#email", email)
      await page.fill("#password", password)
      // Sign-in is a Server Action bound with `formAction`, so the button
      // carries no explicit type= — match it inside the form, not by type.
      await Promise.all([
        page.waitForURL((url) => !url.pathname.startsWith("/auth/"), { timeout: 30_000 }),
        page.locator("form button").last().click(),
      ]).catch(() => fail(`Login failed for ${email}. Did you run \`pnpm seed:demo\`?`))

      for (const route of routes) {
        await page.goto(`${baseUrl}${route.path}`, { waitUntil: "networkidle", timeout: 30_000 })
        // Recharts animates in; a fixed settle beats racing its render.
        await page.waitForTimeout(900)
        const file = path.join(OUT_DIR, `${route.name}-${viewportName}-${theme}.png`)
        await page.screenshot({ path: file, fullPage: true })
        written++
        console.log(`  ${path.relative(process.cwd(), file)}`)
      }

      await context.close()
    }
  }

  await browser.close()
  console.log(`\n✔ ${written} screenshot(s) in ${path.relative(process.cwd(), OUT_DIR)}\n`)
}

main().catch((error) => fail(error.stack ?? String(error)))

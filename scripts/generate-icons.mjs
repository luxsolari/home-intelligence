/**
 * Regenerates the favicon set in `public/` from one source of geometry.
 *
 *   pnpm icons
 *
 * Why this exists: until 0.33.0 the application shipped two different logos.
 * The sidebar and login showed the `HI` ledger monogram; the favicon — so the
 * browser tab, the bookmark and the phone home screen — showed an unrelated
 * house-with-bars pictogram in `#8b2e2e`, a red that appears nowhere in the
 * palette. They diverged because nothing generated one from the other. This
 * script is that missing link: edit MONOGRAM below, run it, and every raster
 * follows.
 *
 * The favicon monogram is deliberately NOT the full mark. The sidebar version
 * carries a ruled frame, a centre crosshair and a register tick, and all three
 * collapse into noise at 16px — rendered side by side, the framed version is
 * unreadable at that size while this one is not. A favicon that cannot be read
 * at 16px has failed at its only job, so the frame and the tick are dropped and
 * the monogram fills the plate instead.
 *
 * Colour inverts against the browser chrome rather than following the app's
 * theme: a light chrome gets a dark plate and vice versa, which is what the
 * previous favicon did and what keeps the tab legible. `apple-icon.png` is a
 * full-bleed square because iOS applies its own corner mask; baking rounded
 * corners in would round it twice.
 */
import path from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const OUT = path.join(ROOT, "public")

// The one place geometry lives. Coordinates are in a 180x180 viewBox.
const MONOGRAM = `
  <g transform="translate(24 30) scale(2.05)">
    <path d="M6 0V56M6 28H34M34 0V56" fill="none" stroke="INK" stroke-width="8"/>
    <path d="M50 0H66M58 0V56M50 56H66" fill="none" stroke="RED" stroke-width="8"/>
  </g>`

const INK = "#0a0a0a"
const CREAM = "#f5efe0"
const RED_ON_DARK = "#e2503f" // lifted, per the dark-mode palette
const RED_ON_LIGHT = "#d3281b"

const svg = ({ plate, ink, red, rx }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180" width="180" height="180">
  <rect width="180" height="180"${rx ? ` rx="${rx}"` : ""} fill="${plate}"/>${MONOGRAM
    .replace(/INK/g, ink)
    .replace(/RED/g, red)}
</svg>`

/** Dark plate: what a light browser chrome gets. */
const darkPlate = (rx = 20) => svg({ plate: INK, ink: CREAM, red: RED_ON_DARK, rx })
/** Light plate: what a dark browser chrome gets. */
const lightPlate = (rx = 20) => svg({ plate: CREAM, ink: INK, red: RED_ON_LIGHT, rx })

/** The themeable SVG favicon, which modern browsers prefer over the PNGs. */
const themeable = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180" width="180" height="180">
  <style>
    :root { --plate: ${INK}; --ink: ${CREAM}; --red: ${RED_ON_DARK}; }
    @media (prefers-color-scheme: dark) {
      :root { --plate: ${CREAM}; --ink: ${INK}; --red: ${RED_ON_LIGHT}; }
    }
  </style>
  <rect width="180" height="180" rx="20" fill="var(--plate)"/>${MONOGRAM
    .replace(/INK/g, "var(--ink)")
    .replace(/RED/g, "var(--red)")}
</svg>`

const RASTERS = [
  { file: "icon-light-32x32.png", size: 32, source: darkPlate(20), note: "light chrome" },
  { file: "icon-dark-32x32.png", size: 32, source: lightPlate(20), note: "dark chrome" },
  { file: "apple-icon.png", size: 180, source: darkPlate(0), note: "iOS masks its own corners" },
]

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
})
const page = await browser.newPage()

for (const { file, size, source, note } of RASTERS) {
  await page.setViewportSize({ width: size, height: size })
  // Render at exactly the target size: downscaling a large raster softens the
  // strokes, and at 16-32px that is the difference between legible and mush.
  await page.setContent(
    `<style>html,body{margin:0;padding:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
  )
  await page.screenshot({ path: path.join(OUT, file), omitBackground: true })
  console.log(`  ${file.padEnd(24)} ${size}x${size}  ${note}`)
}

await browser.close()

const { writeFile } = await import("node:fs/promises")
await writeFile(path.join(OUT, "icon.svg"), themeable() + "\n")
console.log(`  ${"icon.svg".padEnd(24)} vector   follows prefers-color-scheme`)
console.log("\nFavicons regenerated. lib/favicon.ts cache-busts them with APP_VERSION.")

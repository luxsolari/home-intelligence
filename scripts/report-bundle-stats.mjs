import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"

const statsPath = path.join(process.cwd(), ".next", "diagnostics", "route-bundle-stats.json")
if (!fs.existsSync(statsPath)) {
  console.error("Missing .next/diagnostics/route-bundle-stats.json. Run `pnpm build` first.")
  process.exit(1)
}

const stats = JSON.parse(fs.readFileSync(statsPath, "utf8"))
const rows = stats
  .map((entry) => {
    let raw = 0
    let gzip = 0
    for (const chunk of entry.firstLoadChunkPaths) {
      if (!fs.existsSync(chunk)) continue
      const bytes = fs.readFileSync(chunk)
      raw += bytes.length
      gzip += zlib.gzipSync(bytes, { level: 9 }).length
    }
    return { route: entry.route, raw, gzip }
  })
  .sort((a, b) => b.gzip - a.gzip)

for (const row of rows) {
  console.log(`${String(row.gzip).padStart(8)} gzip ${String(row.raw).padStart(9)} raw  ${row.route}`)
}

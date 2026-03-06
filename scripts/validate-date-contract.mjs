import fs from "node:fs"
import path from "node:path"

const ROOT = process.cwd()
const TARGET_DIRS = ["app", "components", "lib"]
const ALLOWED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"])
const IGNORE_SEGMENTS = new Set(["node_modules", ".next", "dist", "build"])

const violations = []

const dateOnlyRiskPattern = /new Date\(([^\n\r\)]*(transaction_date)[^\n\r\)]*)\)/g
const dateFnsRiskPattern = /differenceInDays\(\s*new Date\(/g

function walk(dir) {
  if (!fs.existsSync(dir)) return

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_SEGMENTS.has(entry.name)) continue

    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(fullPath)
      continue
    }

    const ext = path.extname(entry.name)
    if (!ALLOWED_EXTENSIONS.has(ext)) continue

    const content = fs.readFileSync(fullPath, "utf8")
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (dateOnlyRiskPattern.test(line) || dateFnsRiskPattern.test(line)) {
        const relative = path.relative(ROOT, fullPath).replace(/\\/g, "/")
        violations.push(`${relative}:${i + 1} -> ${line.trim()}`)
      }
      dateOnlyRiskPattern.lastIndex = 0
      dateFnsRiskPattern.lastIndex = 0
    }
  }
}

for (const dir of TARGET_DIRS) {
  walk(path.join(ROOT, dir))
}

if (violations.length > 0) {
  console.error("Date contract violations found:")
  for (const violation of violations) {
    console.error(`- ${violation}`)
  }
  process.exit(1)
}

console.log("Date contract check passed.")

import fs from "node:fs"
import path from "node:path"

const ROOT = process.cwd()
const TARGET_DIRS = ["app", "components", "features", "lib"]
const ALLOWED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"])
const IGNORE_SEGMENTS = new Set(["node_modules", ".next", "dist", "build"])

const violations = []

const dateOnlyRiskPattern = /new Date\(([^\n\r\)]*(transaction_date)[^\n\r\)]*)\)/g
const dateFnsRiskPattern = /differenceInDays\(\s*new Date\(/g

// Composing YYYY-MM-DD out of getFullYear()/getMonth()/getDate() reads
// the *runtime's* timezone. On a UTC server that is not the household's date,
// and every affected column is DATE NOT NULL, so the error is unrecoverable.
// Anchored on `getFullYear()}-${` so it matches the date-string composition and
// not legitimate uses like Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()).
const runtimeTimezoneDatePattern = /getFullYear\(\)\}-\$\{/g
// Same helper, applied to "now" instead of to a parsed local date.
const runtimeTimezoneNowPattern = /toDateOnlyStringFromDate\(\s*new Date\(/g
const runtimeTimezoneLocalePattern = /new Date\(\)\.toLocaleDateString\(\s*["\']en-CA["\']/g

// The pattern is only wrong where the runtime timezone is not the viewer's, so
// client components are exempt: there the browser's zone IS the user's.
const CLIENT_DIRECTIVE = /^\s*["']use client["']/
// A line carrying this marker is a reviewed exception; the reason is required.
const ALLOW_MARKER = /date-contract-allow:/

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
    const isClientComponent = lines.slice(0, 3).some((l) => CLIENT_DIRECTIVE.test(l))

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const relative = path.relative(ROOT, fullPath).replace(/\\/g, "/")

      if (dateOnlyRiskPattern.test(line) || dateFnsRiskPattern.test(line)) {
        violations.push(`${relative}:${i + 1} -> ${line.trim()}`)
      }

      const runtimeTz = runtimeTimezoneDatePattern.test(line) || runtimeTimezoneNowPattern.test(line) || runtimeTimezoneLocalePattern.test(line)
      const allowed = ALLOW_MARKER.test(line) || ALLOW_MARKER.test(lines[i - 1] ?? "")
      if (runtimeTz && !isClientComponent && !allowed) {
        violations.push(
          `${relative}:${i + 1} -> ${line.trim()}\n    builds a date-only value from the runtime timezone; use getDateOnlyInTZ(date, timezone) with the household timezone`,
        )
      }

      dateOnlyRiskPattern.lastIndex = 0
      dateFnsRiskPattern.lastIndex = 0
      runtimeTimezoneDatePattern.lastIndex = 0
      runtimeTimezoneNowPattern.lastIndex = 0
      runtimeTimezoneLocalePattern.lastIndex = 0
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

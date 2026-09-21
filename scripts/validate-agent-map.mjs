/**
 * AGENTS.md carries a map of the real tree in its `## Project Structure` block,
 * and a map that has drifted is worse than no map — it sends a reader to a file
 * that is not there. This checks every filename the block names against disk.
 *
 * `csv-parser.ts` survived its own deletion in 0.31.1 precisely because the
 * check that existed then looked at directories and not at files.
 *
 * This script used to also enforce byte-parity between CLAUDE.md and AGENTS.md,
 * which were the same document under two names. Claude Code 2.1.277 falls back
 * to AGENTS.md when a folder has no CLAUDE.md, so the copy was deleted and the
 * parity half of this check went with it. Extraction of the map into docs/ was
 * rejected then and is still rejected: an agent auto-loads AGENTS.md and not
 * docs/, so replacing a correct inline map with an indirection would make the
 * common case worse to fix the rare one.
 */
import fs from "node:fs"
import path from "node:path"

const ROOT = process.cwd()
const FILE = "AGENTS.md"

if (!fs.existsSync(path.join(ROOT, FILE))) {
  console.error(`Agent map: ${FILE} is missing. It is the entry point every agent loads.`)
  process.exit(1)
}

const lines = fs.readFileSync(path.join(ROOT, FILE), "utf8").split(/\r?\n/)
const problems = []

const expectedTitle = `# ${FILE} — Home Intelligence`
if (lines[0] !== expectedTitle) {
  problems.push(`${FILE}:1 title is ${JSON.stringify(lines[0])}, expected ${JSON.stringify(expectedTitle)}`)
}

const structure = lines.join("\n").match(/^## Project Structure\n([\s\S]*?)^## /m)?.[1]

if (!structure) {
  problems.push(`${FILE}: no '## Project Structure' section found`)
} else {
  const roots = ["app", "components", "lib", "hooks", "scripts", "supabase", "docs"]
  const named = new Set(structure.match(/[\w@()[\].-]+\.(?:ts|tsx|mjs|toml|css|sql|md)\b/g) ?? [])
  const onDisk = new Set()
  const walk = (dir, depth = 0) => {
    if (depth > 4 || !fs.existsSync(dir)) return
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full, depth + 1)
      else onDisk.add(e.name)
    }
  }
  for (const r of roots) walk(path.join(ROOT, r))

  const stale = [...named].filter((f) => !onDisk.has(f)).sort()
  if (stale.length > 0) {
    problems.push(`Project Structure names ${stale.length} file(s) that no longer exist: ${stale.join(", ")}`)
  }
}

if (problems.length > 0) {
  console.error("Agent file violations:")
  for (const problem of problems) console.error(`- ${problem}`)
  if (problems.some((p) => p.startsWith("Project Structure"))) {
    console.error("\nThe Project Structure block maps the real tree. Update it when a file moves or goes.")
  }
  process.exit(1)
}

console.log("Agent map check passed (AGENTS.md project map matches the tree).")

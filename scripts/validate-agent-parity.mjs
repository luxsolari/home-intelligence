/**
 * CLAUDE.md and AGENTS.md are the same document under two names: one is what
 * Claude loads, the other is what every other agent loads. Their bodies must be
 * byte-identical, and only the filename in the H1 may differ.
 *
 * Keeping ~500 lines in sync by hand is a promise, not a mechanism. This turns
 * it into one: the files cannot diverge and still pass `pnpm lint`.
 *
 * Extraction into docs/ was the obvious alternative and was rejected — the
 * inline architecture map was checked against the tree and is accurate, and an
 * agent auto-loads these two files but not docs/. Replacing a correct map with
 * an indirection would make the common case worse to fix the rare one.
 */
import fs from "node:fs"
import path from "node:path"

const ROOT = process.cwd()
const FILES = ["CLAUDE.md", "AGENTS.md"]

const missing = FILES.filter((f) => !fs.existsSync(path.join(ROOT, f)))
if (missing.length > 0) {
  console.error(`Agent parity: missing ${missing.join(", ")}.`)
  process.exit(1)
}

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").split(/\r?\n/)
const [claude, agents] = FILES.map(read)

const problems = []

// The title is the one line allowed to differ, and only in the filename.
const titles = { "CLAUDE.md": claude[0], "AGENTS.md": agents[0] }
for (const [file, title] of Object.entries(titles)) {
  const expected = `# ${file} — Home Intelligence`
  if (title !== expected) {
    problems.push(`${file}:1 title is ${JSON.stringify(title)}, expected ${JSON.stringify(expected)}`)
  }
}

// Everything below the title must match exactly.
const [bodyA, bodyB] = [claude.slice(1), agents.slice(1)]
if (bodyA.length !== bodyB.length) {
  problems.push(
    `bodies differ in length: CLAUDE.md has ${bodyA.length} lines after the title, AGENTS.md has ${bodyB.length}`,
  )
}

const diverged = []
for (let i = 0; i < Math.max(bodyA.length, bodyB.length); i += 1) {
  if (bodyA[i] !== bodyB[i]) diverged.push(i + 2) // +2: 1-indexed, past the title
}

if (diverged.length > 0) {
  const shown = diverged.slice(0, 10)
  problems.push(
    `bodies diverge at ${diverged.length} line(s): ${shown.join(", ")}` +
      (diverged.length > shown.length ? `, and ${diverged.length - shown.length} more` : ""),
  )
  const first = diverged[0]
  problems.push(`  CLAUDE.md:${first}  ${JSON.stringify(bodyA[first - 2] ?? "<past end of file>")}`)
  problems.push(`  AGENTS.md:${first}  ${JSON.stringify(bodyB[first - 2] ?? "<past end of file>")}`)
}

if (problems.length > 0) {
  console.error("Agent file parity violations:")
  for (const problem of problems) console.error(`- ${problem}`)
  console.error("\nBoth files carry the same instructions under two names. Edit one, copy it to the other.")
  process.exit(1)
}

console.log("Agent file parity check passed.")

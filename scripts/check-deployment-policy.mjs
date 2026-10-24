import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"

const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"))
assert.deepEqual(config.git?.deploymentEnabled, { "**": false, main: true })
console.log("Git deployment policy allows main only; manual deployments and existing hosted settings still require operator control.")

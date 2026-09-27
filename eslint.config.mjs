import nextVitals from "eslint-config-next/core-web-vitals"
import nextTypescript from "eslint-config-next/typescript"

const config = [
  // Agent worktrees under .claude/ have their own generated .next/ output.
  // ESLint scans them despite .gitignore unless excluded here.
  { ignores: [".claude/**"] },
  ...nextVitals,
  ...nextTypescript,
]

export default config

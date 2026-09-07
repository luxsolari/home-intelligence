import nextVitals from "eslint-config-next/core-web-vitals"
import nextTypescript from "eslint-config-next/typescript"

const config = [
  // Los worktrees de agentes bajo .claude/ son checkouts independientes: traen su
  // propio .next/ con output generado que dispara cientos de errores ajenos al
  // repo. Están en .gitignore, pero ESLint igual los recorre si no se ignoran acá.
  { ignores: [".claude/**"] },
  ...nextVitals,
  ...nextTypescript,
]

export default config

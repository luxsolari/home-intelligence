export type AppEnvironment = "production" | "preview" | "development"

export function getAppEnvironment(): AppEnvironment {
  const env = process.env.VERCEL_ENV
  if (env === "production") return "production"
  if (env === "preview") return "preview"
  return "development"
}

import { getAppEnvironment } from "@/lib/env"
import { SignUpSuccessContent } from "./sign-up-success-content"

export default async function SignUpSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>
}) {
  const { email = "" } = await searchParams
  const env = getAppEnvironment()

  return <SignUpSuccessContent email={email} isLocalDev={env === "development"} />
}

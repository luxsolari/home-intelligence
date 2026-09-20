"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getAppEnvironment } from "@/lib/env"
import { isOnboardingComplete } from "@/lib/actions/user-count"
import { claimInvite, finalizeInviteRedemption, releaseInviteClaim } from "@/lib/invites"
import { logServerError } from "@/lib/server-error-utils"

/**
 * Where a confirmation link should bring the applicant back to.
 *
 * Branch on the deployment's own environment rather than on which variables
 * happen to be set. VERCEL_PROJECT_PRODUCTION_URL holds the project's
 * production domain and is present on *every* deployment, previews included,
 * so testing a preview used to mail out a link pointing at production — where
 * a different build is serving.
 *
 * Whatever this returns must also be in the Supabase project's Redirect URLs
 * allow list. Supabase silently discards an `emailRedirectTo` that is not
 * listed and falls back to the Site URL, which looks like the app ignoring the
 * option rather than the option being rejected.
 */
function getRedirectUrl() {
  switch (getAppEnvironment()) {
    case "production":
      if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
        return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      }
      break
    case "preview":
      // The deployment's own URL, so a preview confirms against the build
      // being tested. Needs a wildcard entry in the allow list, since this
      // changes with every deployment.
      if (process.env.VERCEL_URL) {
        return `https://${process.env.VERCEL_URL}`
      }
      break
    case "development":
      break
  }

  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
}

const signupSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
  fullName: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1),
})

/**
 * Registration is invite-only.
 *
 * The role is read off the invite, never off the form: before this, the
 * sign-up body carried `initial_role` and any visitor could pick their own,
 * defaulting to `member` when the field was absent. Creating the first admin
 * is no longer possible here at all — that belongs to the first-run setup
 * flow, which closes as soon as a profile exists.
 */
export async function signup(formData: FormData) {
  // First run: nobody exists yet, so there is no admin to have issued an
  // invite. The setup flow owns that case.
  if (!(await isOnboardingComplete())) {
    redirect("/auth/setup")
  }

  const parsed = signupSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    fullName: formData.get("full_name"),
    code: formData.get("invite_code"),
  })

  if (!parsed.success) {
    redirect("/auth/sign-up?error=datos")
  }

  const { email, password, fullName, code } = parsed.data

  const claim = await claimInvite(code, email)
  if (!claim.ok) {
    redirect(`/auth/sign-up?error=${claim.reason}`)
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        // Consumed by the handle_new_user trigger. 'admin' is not reachable
        // from here: the invite schema only permits member and viewer.
        initial_role: claim.role,
      },
      emailRedirectTo: `${getRedirectUrl()}/auth/callback`,
    },
  })

  if (error || !data.user) {
    // The account never got created, so the invite should not stay spent.
    await releaseInviteClaim(claim.inviteId)
    logServerError("Signup error:", error?.message ?? "no user returned")
    redirect("/auth/sign-up?error=registro")
  }

  await finalizeInviteRedemption(claim.inviteId, data.user.id)

  revalidatePath("/", "layout")
  redirect(`/auth/sign-up-success?email=${encodeURIComponent(email)}`)
}

export async function resendConfirmationEmail(email: string) {
  const supabase = await createClient()

  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: `${getRedirectUrl()}/auth/callback`,
    },
  })

  return { success: !error, error: error?.message }
}

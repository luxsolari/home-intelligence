"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isOnboardingComplete } from "@/features/people/registration"
import { claimInvite, finalizeInviteRedemption, releaseInviteClaim } from "@/features/people/credentials"
import { logServerError } from "@/lib/server-error-utils"

export async function login(formData: FormData) {
  const supabase = await createClient()

  const email = formData.get("email") as string
  const password = formData.get("password") as string

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    redirect("/auth/error")
  }

  revalidatePath("/", "layout")
  redirect("/")
}

const signupSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
  fullName: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1),
})

/** An address-bound invite replaces email confirmation; create confirmed users. */
export async function signup(formData: FormData) {
  // First run belongs to /auth/setup.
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

  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      // Consumed by the handle_new_user trigger. 'admin' is not reachable
      // from here: the invite schema only permits member and viewer.
      initial_role: claim.role,
    },
  })

  if (error || !data.user) {
    // The account never got created, so the invite should not stay spent.
    await releaseInviteClaim(claim.inviteId)
    logServerError("Signup error:", error?.message ?? "no user returned")
    redirect("/auth/sign-up?error=registro")
  }

  await finalizeInviteRedemption(claim.inviteId, data.user.id)

  const supabase = await createClient()
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })

  if (signInError) {
    // The account exists and the invite was legitimately spent, so the claim
    // stands; only the automatic sign-in failed. They can log in by hand.
    logServerError("Post-signup sign-in error:", signInError.message)
    redirect("/auth/login")
  }

  revalidatePath("/", "layout")
  redirect("/")
}

"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isOnboardingComplete } from "@/lib/actions/user-count"
import { logServerError } from "@/lib/server-error-utils"

function getRedirectUrl() {
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`
  }
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL
  }
  if (process.env.NEXT_PUBLIC_VERCEL_URL) {
    return `https://${process.env.NEXT_PUBLIC_VERCEL_URL}`
  }
  return "http://localhost:3000"
}

export async function signup(formData: FormData) {
  const email = formData.get("email") as string
  const password = formData.get("password") as string
  const fullName = formData.get("full_name") as string
  const rawRole = formData.get("initial_role") as string | null
  const initialRole = rawRole === "viewer" ? "viewer" : "member"

  // Check if this is the first user (will become admin)
  const onboardingComplete = await isOnboardingComplete()
  const isFirstUser = !onboardingComplete

  const adminClient = createAdminClient()

  if (isFirstUser) {
    // First user: auto-confirm and sign in immediately
    console.log("[v0] First user signup - auto-confirming")
    
    const { error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        initial_role: initialRole,
      },
    })

    if (createError) {
      logServerError("Signup error:", createError.message)
      redirect("/auth/error")
    }

    // Sign in the user
    const supabase = await createClient()
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError) {
      logServerError("Auto sign-in error:", signInError.message)
      redirect("/auth/error")
    }

    revalidatePath("/", "layout")
    redirect("/")
  } else {
    // Subsequent users: require email confirmation
    console.log("[v0] Subsequent user signup - requiring email confirmation")
    
    const supabase = await createClient()
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          initial_role: initialRole,
        },
        emailRedirectTo: `${getRedirectUrl()}/auth/callback`,
      },
    })

    if (error) {
      logServerError("Signup error:", error.message)
      redirect("/auth/error")
    }

    revalidatePath("/", "layout")
    redirect(`/auth/sign-up-success?email=${encodeURIComponent(email)}`)
  }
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

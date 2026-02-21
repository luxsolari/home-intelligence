"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

export async function login(formData: FormData) {
  const supabase = await createClient()

  const email = formData.get("email") as string
  const password = formData.get("password") as string

  console.log("[v0] Login attempt for:", email)

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  console.log("[v0] Login result - user:", data?.user?.id || "none", "session:", data?.session ? "yes" : "no", "error:", error?.message || "none")

  if (error) {
    console.log("[v0] Login error, redirecting to /auth/error")
    redirect("/auth/error")
  }

  revalidatePath("/", "layout")
  redirect("/")
}

"use server"

import { createClient } from "@/lib/supabase/server"

export async function isOnboardingComplete(): Promise<boolean> {
  const supabase = await createClient()
  
  const { data, error } = await supabase.rpc('is_onboarding_complete')
  
  if (error) {
    console.error("[v0] Error checking onboarding status:", error.message)
    return false
  }
  
  return data as boolean
}

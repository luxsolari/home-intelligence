"use server"

import { createClient } from "@/lib/supabase/server"
import { logServerError } from "@/lib/server-error-utils"

export async function isOnboardingComplete(): Promise<boolean> {
  const supabase = await createClient()
  
  const { data, error } = await supabase.rpc('is_onboarding_complete')
  
  if (error) {
    logServerError("Error checking onboarding status:", error.message)
    return false
  }
  
  return data as boolean
}

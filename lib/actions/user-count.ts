"use server"

import { createClient } from "@/lib/supabase/server"

export async function getUserCount(): Promise<number> {
  const supabase = await createClient()
  
  const { data, error } = await supabase.rpc('get_user_count')
  
  if (error) {
    console.error("[v0] Error getting user count:", error.message)
    return 0
  }
  
  return data as number
}

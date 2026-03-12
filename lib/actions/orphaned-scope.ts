"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"

export async function getShowOrphanedRecords(): Promise<boolean> {
  const cookieStore = await cookies()
  return cookieStore.get("show_orphaned_records")?.value === "true"
}

export async function setShowOrphanedRecords(show: boolean): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set("show_orphaned_records", String(show), {
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 year
    sameSite: "lax",
    httpOnly: false, // readable client-side for optimistic UI
  })
  revalidatePath("/", "layout")
}

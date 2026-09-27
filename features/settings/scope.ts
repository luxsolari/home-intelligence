"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import type { DataScope } from "@/lib/types"

export async function getDataScope(): Promise<DataScope> {
  const cookieStore = await cookies()
  return cookieStore.get("data_scope")?.value === "mine" ? "mine" : "all"
}

export async function setDataScope(scope: DataScope): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set("data_scope", scope, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 year
    sameSite: "lax",
    httpOnly: false, // readable client-side for optimistic UI
  })
  revalidatePath("/", "layout")
}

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

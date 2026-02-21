import { getNotifications } from "@/lib/actions/notifications"
import { NextResponse } from "next/server"

export async function GET() {
  try {
    const notifications = await getNotifications()
    return NextResponse.json({ success: true, data: notifications })
  } catch (error: any) {
    console.error("[v0] Error fetching notifications:", error)
    return NextResponse.json(
      { success: false, data: [], error: error?.message },
      { status: 500 },
    )
  }
}

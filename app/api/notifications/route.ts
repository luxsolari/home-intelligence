import { getNotifications } from "@/features/dashboard/attention"
import { logClientError } from "@/lib/server-error-utils"
import { NextResponse } from "next/server"

function getErrorMessage(error: unknown) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string") return message
  }
  return "Error desconocido"
}

export async function GET() {
  try {
    const notifications = await getNotifications()
    return NextResponse.json({ success: true, data: notifications })
  } catch (error: unknown) {
    logClientError("Error fetching notifications:", error)
    return NextResponse.json(
      { success: false, data: [], error: getErrorMessage(error) },
      { status: 500 },
    )
  }
}

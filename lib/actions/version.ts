"use server"

import { APP_VERSION } from "@/lib/changelog"

export async function getAppVersion() {
  return APP_VERSION
}

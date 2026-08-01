"use client"

import { createContext, useContext } from "react"
import { DEFAULT_TIME_FORMAT } from "@/lib/date-utils"

const TimeFormatContext = createContext<string>(DEFAULT_TIME_FORMAT)

export function TimeFormatProvider({
  timeFormat,
  children,
}: {
  timeFormat: string
  children: React.ReactNode
}) {
  return <TimeFormatContext.Provider value={timeFormat}>{children}</TimeFormatContext.Provider>
}

/** Returns the user's configured time format (e.g. "12h" or "24h"). */
export function useTimeFormat(): string {
  return useContext(TimeFormatContext)
}

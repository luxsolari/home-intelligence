"use client"

import { createContext, useContext } from "react"

export const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires"

const TimezoneContext = createContext<string>(DEFAULT_TIMEZONE)

export function TimezoneProvider({
  timezone,
  children,
}: {
  timezone: string
  children: React.ReactNode
}) {
  return <TimezoneContext.Provider value={timezone}>{children}</TimezoneContext.Provider>
}

/** Returns the user's configured IANA timezone (e.g. "America/Argentina/Buenos_Aires"). */
export function useTimezone(): string {
  return useContext(TimezoneContext)
}

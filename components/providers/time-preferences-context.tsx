"use client"

import { createContext, useContext, useMemo } from "react"
import { DEFAULT_TIME_FORMAT, DEFAULT_TIMEZONE } from "@/lib/date-utils"

type TimePreferences = {
  timezone: string
  timeFormat: string
}

const TimePreferencesContext = createContext<TimePreferences>({
  timezone: DEFAULT_TIMEZONE,
  timeFormat: DEFAULT_TIME_FORMAT,
})

export function TimePreferencesProvider({
  timezone,
  timeFormat,
  children,
}: TimePreferences & { children: React.ReactNode }) {
  const value = useMemo(() => ({ timezone, timeFormat }), [timezone, timeFormat])
  return <TimePreferencesContext.Provider value={value}>{children}</TimePreferencesContext.Provider>
}

export function useTimezone(): string {
  return useContext(TimePreferencesContext).timezone
}

export function useTimeFormat(): string {
  return useContext(TimePreferencesContext).timeFormat
}

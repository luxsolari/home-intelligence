export type SecurityEvent = "sync_control_unavailable" | "sync_release_failed" | "sync_unexpected_failure"

export interface SecurityEventRecord {
  event: SecurityEvent
  at: string
  runId?: string
}

export function securityEventRecord(event: SecurityEvent, context: { runId?: string } = {}): SecurityEventRecord {
  const runId = context.runId && /^[0-9a-f-]{36}$/i.test(context.runId) ? context.runId : undefined
  return { event, at: new Date().toISOString(), ...(runId ? { runId } : {}) }
}

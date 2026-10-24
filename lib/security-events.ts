import { scheduleSecurityAlert } from "./security-alerts"
import { securityEventRecord, type SecurityEvent } from "./security-event-data"

/** Keep operational signals useful without recording credentials or request bodies. */
export function logSecurityEvent(event: SecurityEvent, context: { runId?: string } = {}) {
  const record = securityEventRecord(event, context)
  console.error(JSON.stringify(record))
  scheduleSecurityAlert(record)
}

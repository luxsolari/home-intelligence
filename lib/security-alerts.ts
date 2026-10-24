import "server-only"

import { createConnection, type Socket } from "node:net"
import nodemailer from "nodemailer"
import { after } from "next/server"
import type { SecurityEventRecord } from "./security-event-data"

const DELIVERY_TIMEOUT_MS = 10_000
const COALESCE_MS = 10 * 60_000
const lastAttempt = new Map<string, number>()
const SMTP_HOSTS = { icloud: "smtp.mail.me.com", gmail: "smtp.gmail.com" } as const

function deliveryEnabled() {
  return process.env.SECURITY_ALERT_EMAIL_ENABLED === "true"
    && process.env.VERCEL_ENV === "production"
    && process.env.NEXT_PUBLIC_DEMO_MODE !== "true"
}

function mailConfiguration() {
  if (!deliveryEnabled()) return null

  const provider = process.env.SECURITY_ALERT_EMAIL_PROVIDER
  const user = process.env.SECURITY_ALERT_SMTP_USER
  const password = process.env.SECURITY_ALERT_SMTP_PASSWORD
  const recipient = process.env.SECURITY_ALERT_EMAIL_TO
  const address = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/
  if (!(provider === "icloud" || provider === "gmail")
    || !user || user.length > 254 || !address.test(user)
    || !recipient || recipient.length > 254 || !address.test(recipient)
    || !password || password.length > 256 || /[\r\n]/.test(password)) return null

  const domain = user.split("@")[1].toLowerCase()
  const senderDomains = provider === "icloud" ? ["icloud.com", "me.com", "mac.com"] : ["gmail.com", "googlemail.com"]
  if (!senderDomains.includes(domain)) return null

  return { host: SMTP_HOSTS[provider], user, password, recipient }
}

function safeRecord(record: SecurityEventRecord) {
  if (!["sync_control_unavailable", "sync_release_failed", "sync_unexpected_failure"].includes(record.event)
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(record.at)) return null
  const runId = record.runId && /^[0-9a-f-]{36}$/i.test(record.runId) ? record.runId : undefined
  return { event: record.event, at: record.at, ...(runId ? { runId } : {}) }
}

/** One attempt only: retrying an ambiguous SMTP result can duplicate accepted mail. */
export async function deliverSecurityAlert(record: SecurityEventRecord): Promise<"sent" | "skipped" | "failed"> {
  const config = mailConfiguration()
  const data = safeRecord(record)
  if (!config || !data) {
    if (deliveryEnabled() && !config) console.error(JSON.stringify({ event: "security_alert_configuration_invalid", at: new Date().toISOString() }))
    return "skipped"
  }

  const sockets = new Set<Socket>()
  let transport: ReturnType<typeof nodemailer.createTransport> | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined
  try {
    transport = nodemailer.createTransport({
      host: config.host,
      port: 587,
      secure: false,
      requireTLS: true,
      tls: { servername: config.host, rejectUnauthorized: true, minVersion: "TLSv1.2" },
      auth: { user: config.user, pass: config.password },
      connectionTimeout: DELIVERY_TIMEOUT_MS,
      greetingTimeout: DELIVERY_TIMEOUT_MS,
      socketTimeout: DELIVERY_TIMEOUT_MS,
      dnsTimeout: DELIVERY_TIMEOUT_MS,
      disableFileAccess: true,
      disableUrlAccess: true,
      logger: false,
      debug: false,
      getSocket: (_options, callback) => {
        const socket = createConnection({ host: config.host, port: 587 })
        sockets.add(socket)
        let handedOff = false
        socket.once("connect", () => {
          handedOff = true
          callback(null, { connection: socket })
        })
        socket.once("error", (error) => {
          if (!handedOff) callback(error)
        })
      },
    })
    await Promise.race([
      transport.sendMail({
        from: config.user,
        to: config.recipient,
        subject: `[Home Intelligence] ${data.event}`,
        text: JSON.stringify(data, null, 2),
      }),
      new Promise<never>((_resolve, reject) => {
        deadline = setTimeout(() => {
          for (const socket of sockets) socket.destroy()
          reject(new Error("Security alert delivery deadline"))
        }, DELIVERY_TIMEOUT_MS)
      }),
    ])
    return "sent"
  } catch {
    // Raw SMTP errors may contain addresses or server details.
    console.error(JSON.stringify({ event: "security_alert_delivery_failed", at: new Date().toISOString(), sourceEvent: data.event }))
    return "failed"
  } finally {
    if (deadline) clearTimeout(deadline)
    for (const socket of sockets) socket.destroy()
    transport?.close()
  }
}

export function scheduleSecurityAlert(record: SecurityEventRecord) {
  if (!safeRecord(record)) return
  if (!mailConfiguration()) {
    if (deliveryEnabled()) console.error(JSON.stringify({ event: "security_alert_configuration_invalid", at: new Date().toISOString() }))
    return
  }
  const now = Date.now()
  const key = record.event
  if (now - (lastAttempt.get(key) ?? 0) < COALESCE_MS) return
  // Process-local suppression only; this is not a global serverless quota.
  lastAttempt.set(key, now)
  try {
    after(async () => { await deliverSecurityAlert(record) })
  } catch {
    console.error(JSON.stringify({ event: "security_alert_schedule_failed", at: new Date().toISOString(), sourceEvent: record.event }))
  }
}

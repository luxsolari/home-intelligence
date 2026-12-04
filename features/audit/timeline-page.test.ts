import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

vi.mock("@/features/audit/queries", () => ({
  AUDIT_PAGE_SIZE: 50,
  AUDIT_PATH: "/admin/auditoria",
  AUDIT_UUID: /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i,
  getAuditAvailability: async () => ({
    status: "available",
    coverage: { visible_since: "2026-12-01T00:00:00Z", capture_active: true, last_pause_at: null },
    client: { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }) }) },
  }),
  getAuditTimeline: async () => [{
    id: "22fad795-e443-4817-95b3-6cabae9248cc",
    occurred_at: "2026-12-03T03:21:45Z", action: "transaction.insert",
    actor_id: null, actor_kind: "system", actor_name: null,
    resource: "transaction", record_id: "22fad795-e443-4817-95b3-6cabae9248cc",
    request_id: null, requester_id: null, requester_name: null, auth_outcome: null,
  }],
  getAuditTimezone: async () => "America/Argentina/Buenos_Aires",
}))
vi.mock("next/link", async () => {
  const React = await import("react")
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", { href: props.href }, props.children) }
})

import AuditoriaPage from "@/app/(dashboard)/admin/auditoria/page"

describe("audit timeline page", () => {
  it("renders a labelled, linked event with resource, actor, and date", async () => {
    const html = renderToStaticMarkup(await AuditoriaPage({ searchParams: Promise.resolve({}) }))
    expect(html).toContain("02 — Resultados")
    expect(html).toContain("Transacciones y proyecciones · Creación")
    expect(html).toContain("Transacciones y proyecciones</span>")
    expect(html).toContain("Usuario")
    expect(html).toContain("Sistema")
    expect(html).toContain("<time dateTime=")
    expect(html).toContain('href="/admin/auditoria/22fad795-e443-4817-95b3-6cabae9248cc"')
  })
})

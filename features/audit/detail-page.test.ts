import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const mocks = vi.hoisted(() => ({ names: vi.fn() }))
vi.mock("@/features/audit/queries", () => ({
  AUDIT_PAGE_SIZE: 50,
  AUDIT_PATH: "/admin/auditoria",
  AUDIT_UUID: /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i,
  getAuditAvailability: async () => ({ status: "available", client: {} }),
  getAuditDetail: async () => ({
    failed: false,
    detail: {
      event: {
        id: "22fad795-e443-4817-95b3-6cabae9248cc",
        occurred_at: "2026-12-03T03:21:45Z", action: "transaction.insert",
        actor_id: null, actor_kind: "system", actor_name: null,
        resource: "transaction", record_id: "22fad795-e443-4817-95b3-6cabae9248cc",
        request_id: null, requester_id: null, requester_name: null, auth_outcome: null,
      },
      effects: [{
        ordinal: 1, resource: "transaction", record_id: "22fad795-e443-4817-95b3-6cabae9248cc",
        operation: "insert", before_values: {
          account_id: "69da63f7-d685-43e3-b91d-19e8eb89f2c9",
          category_id: "c28e93a3-1fcd-41d0-adfe-5a9a04242f38",
        }, after_values: null, changed_fields: [],
      }],
    },
  }),
  getAuditReferenceNames: mocks.names,
  getAuditTimezone: async () => "America/Argentina/Buenos_Aires",
}))
vi.mock("next/link", async () => {
  const React = await import("react")
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", { href: props.href }, props.children) }
})

import AuditDetailPage from "@/app/(dashboard)/admin/auditoria/[id]/page"

describe("audit detail page", () => {
  it("renders names beside references and keeps missing references as UUIDs", async () => {
    mocks.names.mockResolvedValue({ accounts: { "69da63f7-d685-43e3-b91d-19e8eb89f2c9": "Cuenta principal" } })
    const html = renderToStaticMarkup(await AuditDetailPage({
      params: Promise.resolve({ id: "22fad795-e443-4817-95b3-6cabae9248cc" }),
      searchParams: Promise.resolve({}),
    }))
    expect(html).toContain("Cuenta principal · 69da63f7-d685-43e3-b91d-19e8eb89f2c9")
    expect(html).toContain("c28e93a3-1fcd-41d0-adfe-5a9a04242f38")
    expect(html).toContain("Cuenta de origen")
    expect(html).toContain("Creación")
    expect(html).toContain("Antes")
    expect(html).toContain("Después")
    expect(html).toContain("lucide-arrow-right")
    expect(html).toContain("Transacciones y proyecciones")
  })
})

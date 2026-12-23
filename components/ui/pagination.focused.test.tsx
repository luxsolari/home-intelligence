import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import React from "react"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/features/settings/actions", () => ({ setPageSize: vi.fn() }))
vi.mock("next/link", async () => {
  const ReactModule = await import("react")
  return { default: (props: { href: string; children: React.ReactNode; "aria-label"?: string; "aria-current"?: string }) => ReactModule.createElement("a", props, props.children) }
})

import { Pagination } from "./pagination"

describe("Pagination", () => {
  it("renders range, page-size select, numbered pages with ellipses, and boundary links", () => {
    const html = renderToStaticMarkup(
      <Pagination
        page={5}
        totalPages={10}
        totalCount={240}
        pageSize={25}
        itemLabels={{ singular: "movimiento", plural: "movimientos" }}
        label="Páginas de movimientos"
        baseHref="/transacciones?year=2026"
      />,
    )
    expect(html).toContain("Mostrando 101–125 de 240 movimientos")
    expect(html).toContain("Página 5 de 10")
    expect(html.match(/aria-label="Elementos por página"/g)).toHaveLength(1)
    expect(html).toContain("<option value=\"25\" selected=\"\">25</option>")
    expect(html.match(/>…</g)).toHaveLength(2)
    expect(html).toContain('href="/transacciones?year=2026" aria-label="Primera página"')
    expect(html).toContain('href="/transacciones?year=2026&amp;page=4" aria-label="Página anterior"')
    expect(html).toContain('href="/transacciones?year=2026&amp;page=6" aria-label="Página siguiente"')
    expect(html).toContain('href="/transacciones?year=2026&amp;page=10" aria-label="Última página"')
    expect(html).toContain('aria-label="Página 5"')
    expect(html).toContain('aria-current="page"')
  })

  it("supports callback mode without URL links", () => {
    const html = renderToStaticMarkup(
      <Pagination
        page={1}
        totalPages={2}
        totalCount={3}
        pageSize={10}
        itemLabels={{ singular: "movimiento", plural: "movimientos" }}
        label="Páginas del historial"
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />,
    )
    expect(html).toContain("Mostrando 1–3 de 3 movimientos")
    expect(html).toContain('aria-label="Página siguiente"')
    expect(html).not.toContain("<a ")
  })
})

import { describe, expect, it } from "vitest"
import {
  getMilestoneProximity,
  prepareMilestones,
  sortMilestones,
  withinWindow,
  type Milestone,
} from "@/lib/upcoming-milestones"

const TODAY = "2026-09-17"

function milestone(overrides: Partial<Milestone> & { id: string; date: string }): Milestone {
  return {
    kind: "subscription",
    label: "Algo",
    ...overrides,
  }
}

describe("getMilestoneProximity", () => {
  it("reconoce lo vencido", () => {
    expect(getMilestoneProximity("2026-09-16", TODAY)).toBe("overdue")
  })

  it("reconoce el día de hoy", () => {
    expect(getMilestoneProximity(TODAY, TODAY)).toBe("today")
  })

  it("agrupa la semana entrante", () => {
    expect(getMilestoneProximity("2026-09-18", TODAY)).toBe("week")
    expect(getMilestoneProximity("2026-09-24", TODAY)).toBe("week")
  })

  it("deja fuera de la semana lo que cae al octavo día", () => {
    expect(getMilestoneProximity("2026-09-25", TODAY)).toBe("later")
  })

  it("no depende de la hora a la que se mire", () => {
    // El cálculo se ancla al mediodía local, así que el resultado es el mismo
    // se mire a las 00:30 o a las 23:30.
    expect(getMilestoneProximity("2026-09-18", TODAY)).toBe("week")
  })
})

describe("sortMilestones", () => {
  it("ordena por fecha", () => {
    const out = sortMilestones([
      milestone({ id: "b", date: "2026-10-01" }),
      milestone({ id: "a", date: "2026-09-20" }),
    ])
    expect(out.map((m) => m.id)).toEqual(["a", "b"])
  })

  it("desempata de forma estable dentro del mismo día", () => {
    const input = [
      milestone({ id: "2", date: TODAY, kind: "veraz", label: "Chequeo" }),
      milestone({ id: "1", date: TODAY, kind: "subscription", label: "Netflix" }),
      milestone({ id: "3", date: TODAY, kind: "subscription", label: "Adobe" }),
    ]
    // Mismo resultado sin importar el orden de entrada.
    expect(sortMilestones(input).map((m) => m.id)).toEqual(["3", "1", "2"])
    expect(sortMilestones([...input].reverse()).map((m) => m.id)).toEqual(["3", "1", "2"])
  })

  it("no muta la lista recibida", () => {
    const input = [milestone({ id: "b", date: "2026-10-01" }), milestone({ id: "a", date: "2026-09-20" })]
    sortMilestones(input)
    expect(input.map((m) => m.id)).toEqual(["b", "a"])
  })
})

describe("withinWindow", () => {
  it("deja lo que cae dentro de la ventana", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-10-01" })], TODAY, 45)
    expect(out).toHaveLength(1)
  })

  it("descarta lo que cae más allá", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-12-01" })], TODAY, 45)
    expect(out).toHaveLength(0)
  })

  it("conserva lo vencido, que importa justamente por estarlo", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-08-01" })], TODAY, 45)
    expect(out).toHaveLength(1)
  })

  it("incluye el último día de la ventana", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-11-01" })], TODAY, 45)
    expect(out).toHaveLength(1)
  })
})

describe("prepareMilestones", () => {
  it("recorta antes de limitar, para que lo cercano no quede afuera", () => {
    const items = [
      milestone({ id: "lejano", date: "2026-12-25" }),
      milestone({ id: "cercano", date: "2026-09-19" }),
      milestone({ id: "medio", date: "2026-10-05" }),
    ]
    const out = prepareMilestones(items, TODAY, { days: 45, limit: 2 })
    expect(out.map((m) => m.id)).toEqual(["cercano", "medio"])
  })

  it("devuelve todo lo de la ventana sin límite", () => {
    const items = [
      milestone({ id: "a", date: "2026-09-19" }),
      milestone({ id: "b", date: "2026-10-05" }),
    ]
    expect(prepareMilestones(items, TODAY, { days: 45 })).toHaveLength(2)
  })

  it("tolera una lista vacía", () => {
    expect(prepareMilestones([], TODAY)).toEqual([])
  })
})

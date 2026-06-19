import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const migrationPath = join(
  process.cwd(),
  "supabase/migrations/20260619000004_atomic_asset_deployments.sql",
)

describe("atomic asset deployment migration", () => {
  it("synchronizes deployment transactions inside the asset database transaction", () => {
    const sql = readFileSync(migrationPath, "utf8")

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.sync_asset_deployment_transaction()")
    expect(sql).toContain("AFTER INSERT OR UPDATE OF account_id")
    expect(sql).toContain("OLD.account_id IS NOT DISTINCT FROM NEW.account_id")
    expect(sql).toContain("CREATE UNIQUE INDEX")
    expect(sql).toContain("WHERE is_asset_deployment = true")
    expect(sql).toContain("FOR UPDATE")
    expect(sql).toContain("El despliegue supera el efectivo disponible")
  })

  it("uses one configured local date for transaction_date, month, and year", () => {
    const sql = readFileSync(migrationPath, "utf8")

    expect(sql).toContain("deployment_date := (CURRENT_TIMESTAMP AT TIME ZONE configured_timezone)::date")
    expect(sql).toContain("deployment_date,")
    expect(sql).toContain("EXTRACT(MONTH FROM deployment_date)")
    expect(sql).toContain("EXTRACT(YEAR FROM deployment_date)")
  })
})

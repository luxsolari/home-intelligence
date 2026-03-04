"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, Link2, Check, AlertCircle, FileSpreadsheet } from "lucide-react"

interface SheetInfo {
  name: string
  gid: string
}

interface DownloadedSheetResult {
  gid: string
  csv: string
  error?: string
}

interface GoogleSheetsImportProps {
  onSheetsLoaded: (sheets: { name: string; gid: string; csv: string }[]) => void
}

export function GoogleSheetsImport({ onSheetsLoaded }: GoogleSheetsImportProps) {
  const [url, setUrl] = useState("")
  const [isLoadingSheets, setIsLoadingSheets] = useState(false)
  const [sheets, setSheets] = useState<SheetInfo[]>([])
  const [selectedGids, setSelectedGids] = useState<Set<string>>(new Set())
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFetchSheets = async () => {
    if (!url.trim()) return

    setIsLoadingSheets(true)
    setError(null)
    setSheets([])
    setSelectedGids(new Set())

    try {
      const res = await fetch(`/api/import/google-sheets?url=${encodeURIComponent(url)}`)
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || "Error al acceder al spreadsheet")
        return
      }

      setSpreadsheetId(data.spreadsheetId)
      setSheets(data.sheets)
      // Select all sheets by default
      setSelectedGids(new Set(data.sheets.map((s: SheetInfo) => s.gid)))
    } catch {
      setError("Error de conexion. Verifica tu internet y que el link sea publico.")
    } finally {
      setIsLoadingSheets(false)
    }
  }

  const handleToggleSheet = (gid: string) => {
    setSelectedGids((prev) => {
      const next = new Set(prev)
      if (next.has(gid)) {
        next.delete(gid)
      } else {
        next.add(gid)
      }
      return next
    })
  }

  const handleImportSheets = async () => {
    if (!spreadsheetId || selectedGids.size === 0) return

    setIsDownloading(true)
    setError(null)

    try {
      const res = await fetch("/api/import/google-sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spreadsheetId,
          gids: Array.from(selectedGids),
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || "Error al descargar las hojas")
        return
      }

      const results = (data.results || []) as DownloadedSheetResult[]
      const loadedSheets = results
        .filter((r) => r.csv && !r.error)
        .map((r) => {
          const sheetInfo = sheets.find((s) => s.gid === r.gid)
          return {
            name: sheetInfo?.name || `Hoja ${r.gid}`,
            gid: r.gid,
            csv: r.csv,
          }
        })

      if (loadedSheets.length === 0) {
        setError("No se pudo descargar ninguna hoja. Verifica que el spreadsheet sea publico.")
        return
      }

      const errors = results.filter((r) => r.error)
      if (errors.length > 0) {
        setError(`Se cargaron ${loadedSheets.length} hojas, pero ${errors.length} fallaron: ${errors[0].error}`)
      }

      onSheetsLoaded(loadedSheets)
    } catch {
      setError("Error de conexion al descargar las hojas.")
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="sheets-url" className="text-sm font-medium">
          URL del Google Sheet
        </Label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="sheets-url"
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="pl-9"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleFetchSheets()
              }}
            />
          </div>
          <Button onClick={handleFetchSheets} disabled={isLoadingSheets || !url.trim()}>
            {isLoadingSheets ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Conectar"
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          El spreadsheet debe ser publico (Compartir {'>'} Cualquier persona con el enlace)
        </p>
      </div>

      {error && (
        <Card className="border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <p className="text-sm text-red-900 dark:text-red-100">{error}</p>
          </div>
        </Card>
      )}

      {sheets.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Hojas encontradas ({sheets.length})</p>

          <div className="grid gap-2 sm:grid-cols-2">
            {sheets.map((sheet) => {
              const selected = selectedGids.has(sheet.gid)
              return (
                <button
                  key={sheet.gid}
                  type="button"
                  onClick={() => handleToggleSheet(sheet.gid)}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-muted-foreground/50"
                  }`}
                >
                  <div
                    className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/30"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                  </div>
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">{sheet.name}</span>
                  </div>
                </button>
              )
            })}
          </div>

          <Button
            onClick={handleImportSheets}
            disabled={isDownloading || selectedGids.size === 0}
            className="w-full"
          >
            {isDownloading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Descargando hojas...
              </>
            ) : (
              <>
                <FileSpreadsheet className="mr-2 h-4 w-4" />
                Importar {selectedGids.size} {selectedGids.size === 1 ? "hoja" : "hojas"}
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  )
}

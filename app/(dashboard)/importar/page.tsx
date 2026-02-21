"use client"

import { useState, useMemo, useCallback } from "react"
import { Header } from "@/components/layout/header"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { FileUpload } from "@/components/importar/file-upload"
import { ColumnMapper, type ColumnMapping } from "@/components/importar/column-mapper"
import { ImportPreview } from "@/components/importar/import-preview"
import { parseCSV, parseNumber, normalizeTransactionType, normalizeCategory, isCajaFormat, parseCajaSheet, isSubscriptionFormat, parseSubscriptionSheet, TEMPLATE_CSV, TEMPLATE_LIBRETITA_CSV, type ParsedSubscription } from "@/lib/csv-parser"
import { importTransactions, importSubscriptions, type ImportRow } from "@/lib/actions/import"
import { GoogleSheetsImport } from "@/components/importar/google-sheets-import"
import {
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileSpreadsheet,
  ArrowRight,
  FileUp,
  Link2,
} from "lucide-react"

type Step = "upload" | "map" | "preview" | "result"
type Source = "csv" | "sheets"

interface ImportResultState {
  imported: number
  skipped: number
  errors: { row: number; message: string }[]
}

export default function ImportarPage() {
  const [source, setSource] = useState<Source>("csv")
  const [step, setStep] = useState<Step>("upload")
  const [csvContent, setCsvContent] = useState<string | null>(null)
  const [csvHeaders, setCsvHeaders] = useState<string[]>([])
  const [csvRows, setCsvRows] = useState<Record<string, string>[]>([])
  const [mapping, setMapping] = useState<ColumnMapping>({})
  const [isImporting, setIsImporting] = useState(false)
  const [result, setResult] = useState<ImportResultState | null>(null)
  const [isCaja, setIsCaja] = useState(false)
  const [cajaRows, setCajaRows] = useState<ImportRow[]>([])
  const [isSubs, setIsSubs] = useState(false)
  const [subsRows, setSubsRows] = useState<ParsedSubscription[]>([])
  // Google Sheets multi-sheet state
  const [pendingSheets, setPendingSheets] = useState<{ name: string; gid: string; csv: string }[]>([])
  const [currentSheetIndex, setCurrentSheetIndex] = useState(0)
  const [allResults, setAllResults] = useState<{ name: string; imported: number; skipped: number; errors: number }[]>([])

  const handleFileLoaded = useCallback((content: string, _fileName?: string) => {
    const parsed = parseCSV(content)
    setCsvContent(content)
    setCsvHeaders(parsed.headers)
    setCsvRows(parsed.rows)

    // Check if this is a Suscripciones sheet
    if (isSubscriptionFormat(parsed.headers, parsed.rows)) {
      setIsSubs(true)
      setIsCaja(false)
      const transformed = parseSubscriptionSheet(parsed.headers, parsed.rows)
      setSubsRows(transformed)
      setCajaRows([])
      setStep("preview")
      return
    }

    // Check if this is a Caja-format sheet
    if (isCajaFormat(parsed.headers, parsed.rows)) {
      setIsCaja(true)
      setIsSubs(false)
      const transformed = parseCajaSheet(content)
      setCajaRows(transformed)
      setSubsRows([])
      setStep("preview")
      return
    }

    setIsCaja(false)
    setCajaRows([])
    setIsSubs(false)
    setSubsRows([])

    // Auto-map columns by matching names - support multiple formats
    const autoMapping: ColumnMapping = {}

    // Map of DB field -> possible CSV column names
    const fieldAliases: Record<string, string[]> = {
      description: ["description", "descripcion", "concepto", "detalle", "nombre"],
      amount_ars: ["amount_ars", "monto_ars", "monto ars", "monto_ars", "ars", "monto"],
      amount_usd_oficial: ["amount_usd_oficial", "usd_oficial", "usd oficial", "monto_usd", "monto usd", "usd"],
      amount_usd_crypto: ["amount_usd_crypto", "usd_crypto", "usd crypto", "usd_cripto", "usd cripto"],
      transaction_type: ["transaction_type", "tipo", "type", "tipo_transaccion"],
      transaction_date: ["transaction_date", "fecha", "date"],
      category_name: ["category_name", "categoria", "category", "rubro"],
      notes: ["notes", "notas", "observaciones", "observacion", "comentario"],
    }

    parsed.headers.forEach((header) => {
      const normalized = header.toLowerCase().trim().replace(/\s+/g, "_")
      for (const [field, aliases] of Object.entries(fieldAliases)) {
        if (aliases.some((a) => normalized === a.replace(/\s+/g, "_") || normalized.includes(a.replace(/\s+/g, "_")))) {
          if (!autoMapping[field]) {
            autoMapping[field] = header
          }
        }
      }
    })

    setMapping(autoMapping)
    setStep("map")
  }, [])

  const mappedRows: ImportRow[] = useMemo(() => {
    if (csvRows.length === 0 || Object.keys(mapping).length === 0) return []

    return csvRows
      .map((row) => ({
        description: row[mapping.description] || "",
        amount_ars: parseNumber(row[mapping.amount_ars] || "0"),
        amount_usd_oficial: parseNumber(row[mapping.amount_usd_oficial] || "0"),
        amount_usd_crypto: parseNumber(row[mapping.amount_usd_crypto] || "0"),
        transaction_type: normalizeTransactionType(row[mapping.transaction_type] || "expense"),
        transaction_date: row[mapping.transaction_date] || "",
        category_name: normalizeCategory(row[mapping.category_name] || ""),
        notes: row[mapping.notes] || "",
      }))
      .filter((row) => row.description || row.amount_ars || row.amount_usd_oficial)
  }, [csvRows, mapping])

  const activeRows = isCaja ? cajaRows : mappedRows

  const canProceedToPreview = useMemo(() => {
    if (isCaja) return cajaRows.length > 0
    return mapping.description && mapping.category_name
  }, [mapping, isCaja, cajaRows])

  const handleImport = async () => {
    setIsImporting(true)
    try {
      const res = isSubs
        ? await importSubscriptions(subsRows)
        : await importTransactions(activeRows)
      setResult({ imported: res.imported, skipped: res.skipped, errors: res.errors })
      setStep("result")
    } catch (error) {
      setResult({ imported: 0, skipped: 0, errors: [{ row: 0, message: "Error inesperado al importar" }] })
      setStep("result")
    }
    setIsImporting(false)
  }

  const handleReset = () => {
    setStep("upload")
    setCsvContent(null)
    setCsvHeaders([])
    setCsvRows([])
    setMapping({})
    setResult(null)
    setIsCaja(false)
    setCajaRows([])
    setIsSubs(false)
    setSubsRows([])
    setPendingSheets([])
    setCurrentSheetIndex(0)
    setAllResults([])
  }

  const handleSheetsLoaded = useCallback(
    (sheets: { name: string; gid: string; csv: string }[]) => {
      if (sheets.length === 0) return

      setPendingSheets(sheets)
      setCurrentSheetIndex(0)
      setAllResults([])

      // Process the first sheet
      processSheetContent(sheets[0].csv)
    },
    [],
  )

  const processSheetContent = (content: string) => {
    // Reuse the same logic as handleFileLoaded
    handleFileLoaded(content)
  }

  const handleNextSheet = () => {
    const nextIndex = currentSheetIndex + 1
    if (nextIndex >= pendingSheets.length) {
      // All done, show combined results
      return
    }

    // Save current result
    if (result) {
      setAllResults((prev) => [
        ...prev,
        {
          name: pendingSheets[currentSheetIndex].name,
          imported: result.imported,
          skipped: result.skipped,
          errors: result.errors.length,
        },
      ])
    }

    setCurrentSheetIndex(nextIndex)
    setStep("upload") // reset step temporarily
    setResult(null)

    // Process next sheet
    setTimeout(() => {
      processSheetContent(pendingSheets[nextIndex].csv)
    }, 100)
  }

  const handleDownloadTemplate = () => {
    const blob = new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "gasfin_template.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleDownloadLibretitaTemplate = () => {
    const blob = new Blob([TEMPLATE_LIBRETITA_CSV], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "gasfin_libretita_template.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col">
      <Header title="Importar" subtitle="Carga masiva de transacciones desde CSV o Google Sheets" />

      <div className="space-y-6 p-6">
        {/* Steps indicator */}
        <div className="flex items-center gap-2">
          {[
            { key: "upload", label: "1. Subir archivo" },
            { key: "map", label: "2. Mapear columnas" },
            { key: "preview", label: "3. Vista previa" },
            { key: "result", label: "4. Resultado" },
          ].map((s, i) => (
            <div key={s.key} className="flex items-center gap-2">
              {i > 0 && <ArrowRight className="h-3 w-3 text-muted-foreground" />}
              <span
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  step === s.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {s.label}
              </span>
            </div>
          ))}
        </div>

        {/* Step 1: Upload */}
        {step === "upload" && (
          <div className="space-y-4">
            {/* Source selector */}
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              <button
                type="button"
                onClick={() => setSource("csv")}
                className={`flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                  source === "csv"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileUp className="h-4 w-4" />
                Archivo CSV
              </button>
              <button
                type="button"
                onClick={() => setSource("sheets")}
                className={`flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                  source === "sheets"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Link2 className="h-4 w-4" />
                Google Sheets
              </button>
            </div>

            {source === "csv" ? (
              <FileUpload onFileLoaded={handleFileLoaded} />
            ) : (
              <Card className="p-6">
                <GoogleSheetsImport onSheetsLoaded={handleSheetsLoaded} />
              </Card>
            )}

            {/* Sheet processing indicator */}
            {pendingSheets.length > 1 && (
              <Card className="border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950">
                <div className="flex items-center gap-3">
                  <FileSpreadsheet className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                      Procesando hoja {currentSheetIndex + 1} de {pendingSheets.length}: {pendingSheets[currentSheetIndex]?.name}
                    </p>
                    {allResults.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {allResults.map((r, i) => (
                          <p key={i} className="text-xs text-blue-700 dark:text-blue-300">
                            {r.name}: {r.imported} importados{r.skipped > 0 ? `, ${r.skipped} omitidos` : ""}{r.errors > 0 ? `, ${r.errors} errores` : ""}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            )}

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4">
                <div className="flex items-start gap-4">
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 text-muted-foreground" />
                  <div className="flex-1">
                    <h3 className="font-serif text-sm font-semibold">Formato estandar</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      CSV con columnas: descripcion, montos (ARS/USD), tipo, fecha y categoria.
                      Se detectan delimitadores automaticamente (coma, punto y coma, tab).
                    </p>
                    <div className="mt-3 overflow-x-auto rounded bg-muted/50 p-3">
                      <code className="block whitespace-pre text-[11px] leading-relaxed text-foreground">
                        {`description;amount_ars;tipo;fecha;categoria
Alquiler;300000;expense;2025-01-15;Alquiler
Sueldo;2233828;income;2025-01-05;Sueldo`}
                      </code>
                    </div>
                    <Button variant="outline" size="sm" className="mt-3" onClick={handleDownloadTemplate}>
                      <Download className="mr-2 h-3.5 w-3.5" />
                      Template estandar
                    </Button>
                  </div>
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-start gap-4">
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 text-muted-foreground" />
                  <div className="flex-1">
                    <h3 className="font-serif text-sm font-semibold">Formato La Libretita</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Compatible con tu hoja de Google Sheets. Acepta tipos como
                      {' "1 - Gasto"'}, {'"2 - Sueldo"'}, montos con formato {'"$ 1.234,56"'} y
                      fechas DD/MM/YYYY.
                    </p>
                    <div className="mt-3 overflow-x-auto rounded bg-muted/50 p-3">
                      <code className="block whitespace-pre text-[11px] leading-relaxed text-foreground">
                        {`Concepto;Rubro;Monto ARS;Tipo
VISA;Tarjetas;$ 1.000.000;1 - Gasto
Sueldo;Trabajo;$ 2.700.000;2 - Sueldo`}
                      </code>
                    </div>
                    <Button variant="outline" size="sm" className="mt-3" onClick={handleDownloadLibretitaTemplate}>
                      <Download className="mr-2 h-3.5 w-3.5" />
                      Template Libretita
                    </Button>
                  </div>
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-start gap-4">
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 text-muted-foreground" />
                  <div className="flex-1">
                    <h3 className="font-serif text-sm font-semibold">Hoja Caja (auto)</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Si exportas la hoja "Caja", el sistema transpone los meses (columnas)
                      a transacciones individuales automaticamente.
                    </p>
                    <div className="mt-3 overflow-x-auto rounded bg-muted/50 p-3">
                      <code className="block whitespace-pre text-[11px] leading-relaxed text-foreground">
                        {`GASTOS | enero/2026 ARS...
ALQUILER| $ 240.000,00`}
                      </code>
                    </div>
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      Detecta secciones GASTOS/INGRESOS/TRANSFERENCIAS
                    </p>
                  </div>
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-start gap-4">
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 text-muted-foreground" />
                  <div className="flex-1">
                    <h3 className="font-serif text-sm font-semibold">Suscripciones (auto)</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Exporta la hoja "Suscripciones/Herramientas". Se detectan columnas como
                      Herramienta, Rubro, Costo USD, Periodicidad y Tarjeta.
                    </p>
                    <div className="mt-3 overflow-x-auto rounded bg-muted/50 p-3">
                      <code className="block whitespace-pre text-[11px] leading-relaxed text-foreground">
                        {`Herramienta;Rubro;USD;Period.
ChatGPT;GenAI;$20;Mensual`}
                      </code>
                    </div>
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      Se importa a la tabla de Suscripciones, no a Transacciones
                    </p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        )}

        {/* Step 2: Column mapping */}
        {step === "map" && (
          <div className="space-y-4">
            <ColumnMapper csvHeaders={csvHeaders} mapping={mapping} onMappingChange={setMapping} />

            <div className="flex items-center justify-between">
              <Button variant="outline" onClick={handleReset}>
                Volver
              </Button>
              <Button disabled={!canProceedToPreview} onClick={() => setStep("preview")}>
                Continuar a vista previa
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Preview */}
        {step === "preview" && (
          <div className="space-y-4">
            {isSubs && (
              <Card className="border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950">
                <div className="flex items-center gap-3">
                  <FileSpreadsheet className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <div>
                    <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                      Hoja Suscripciones/Herramientas detectada
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-300">
                      Se encontraron {subsRows.length} suscripciones para importar a la tabla de suscripciones.
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {isCaja && (
              <Card className="border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950">
                <div className="flex items-center gap-3">
                  <FileSpreadsheet className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <div>
                    <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                      Formato Hoja Caja detectado
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-300">
                      Se transformaron {activeRows.length} transacciones desde la estructura pivotada (meses como columnas).
                      Las fechas se asignaron al dia 15 de cada mes.
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {isSubs ? (
              <Card className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="px-4 py-3 text-left font-medium">Servicio</th>
                        <th className="px-4 py-3 text-left font-medium">Rubro</th>
                        <th className="px-4 py-3 text-right font-medium">USD</th>
                        <th className="px-4 py-3 text-right font-medium">ARS</th>
                        <th className="px-4 py-3 text-left font-medium">Periodo</th>
                        <th className="px-4 py-3 text-left font-medium">Pago</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subsRows.slice(0, 50).map((row, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="px-4 py-2.5 font-medium">{row.service_name}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{row.category}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.cost_usd > 0 ? `$${row.cost_usd.toFixed(2)}` : "-"}</td>
                          <td className="px-4 py-2.5 text-right font-mono">{row.cost_ars > 0 ? `$${row.cost_ars.toLocaleString("es-AR")}` : "-"}</td>
                          <td className="px-4 py-2.5">{row.period}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{row.payment_method || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {subsRows.length > 50 && (
                  <p className="border-t px-4 py-2 text-xs text-muted-foreground">
                    Mostrando 50 de {subsRows.length} suscripciones
                  </p>
                )}
              </Card>
            ) : (
              <ImportPreview rows={activeRows} />
            )}

            <div className="flex items-center justify-between">
              <Button variant="outline" onClick={() => (isCaja || isSubs) ? handleReset() : setStep("map")}>
                {(isCaja || isSubs) ? "Volver al inicio" : "Volver al mapeo"}
              </Button>
              <Button onClick={handleImport} disabled={isImporting || (isSubs ? subsRows.length === 0 : activeRows.length === 0)}>
                {isImporting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Importando...
                  </>
                ) : (
                  <>
                    <Upload className="mr-2 h-4 w-4" />
                    Importar {isSubs ? `${subsRows.length} suscripciones` : `${activeRows.length} transacciones`}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Result */}
        {step === "result" && result && (
          <div className="space-y-4">
            {result.imported > 0 && (
              <Card className="border-income/30 bg-income/5 p-6">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-6 w-6 text-income" />
                  <div>
                    <p className="font-serif font-semibold">
                      {result.imported} transacciones importadas
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Los datos fueron cargados exitosamente a la base de datos
                      {result.skipped > 0 && ` (${result.skipped} filas vacias omitidas)`}
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {result.errors.length > 0 && (
              <Card className="border-expense/30 bg-expense/5 p-6">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-6 w-6 text-expense" />
                  <div>
                    <p className="font-serif font-semibold">
                      {result.errors.length} errores encontrados
                    </p>
                    <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {result.errors.slice(0, 10).map((err, idx) => (
                        <li key={idx}>
                          Fila {err.row}: {err.message}
                        </li>
                      ))}
                      {result.errors.length > 10 && (
                        <li>...y {result.errors.length - 10} errores mas</li>
                      )}
                    </ul>
                  </div>
                </div>
              </Card>
            )}

            <div className="flex gap-3">
              {pendingSheets.length > 1 && currentSheetIndex < pendingSheets.length - 1 ? (
                <Button onClick={handleNextSheet}>
                  <ArrowRight className="mr-2 h-4 w-4" />
                  Siguiente hoja: {pendingSheets[currentSheetIndex + 1]?.name}
                </Button>
              ) : (
                <>
                  <Button onClick={handleReset}>Importar otro archivo</Button>
                  <Button variant="outline" asChild>
                    <a href={isSubs ? "/suscripciones" : "/transacciones"}>
                      {isSubs ? "Ver suscripciones" : "Ver transacciones"}
                    </a>
                  </Button>
                </>
              )}
            </div>

            {/* Summary of all sheets processed */}
            {allResults.length > 0 && (
              <Card className="p-4">
                <h3 className="mb-3 font-serif text-sm font-semibold">Resumen por hoja</h3>
                <div className="space-y-2">
                  {allResults.map((r, i) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <span className="font-medium">{r.name}</span>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="text-income">{r.imported} importados</span>
                        {r.skipped > 0 && <span>{r.skipped} omitidos</span>}
                        {r.errors > 0 && <span className="text-expense">{r.errors} errores</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

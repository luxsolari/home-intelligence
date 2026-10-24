export type CsvCell = string | number | boolean | null | undefined

function escapeCell(value: CsvCell): string {
  let text = String(value ?? "")
  // Keep numeric cells numeric; text may hide a formula behind whitespace.
  if (typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@＝＋－＠\t\r\n]/u.test(value)) {
    text = `'${text}`
  }
  return `"${text.replace(/"/g, '""')}"`
}

/** Spreadsheet-oriented CSV: risky text gains a literal apostrophe prefix. */
export function toCsv(headers: string[], rows: CsvCell[][]): string {
  return [headers.join(";"), ...rows.map((row) => row.map(escapeCell).join(";"))].join("\n")
}

import "server-only"

const MAX_RESPONSE_BYTES = 8 * 1024 * 1024
const TIMEOUT_MS = 15_000

/** Bound the body as well as headers; a timeout covers streamed responses too. */
export async function fetchSyncResponse(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  const reader = response.body?.getReader()
  if (!reader) return response
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_RESPONSE_BYTES) throw new Error("La respuesta del proveedor supera el límite permitido")
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength }
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
}

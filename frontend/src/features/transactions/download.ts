import {
  apiBaseUrl,
  ApiError,
  getAccessToken,
  NETWORK_ERROR,
  refreshAccessToken,
  toApiError,
} from "@/lib/api-client"

export type FetchedFile = { blob: Blob; filename: string }

/**
 * Filename from a Content-Disposition header: RFC 5987 `filename*=UTF-8''…` first, then
 * `filename="…"`, else the fallback. Path separators are dropped so a name can't point elsewhere.
 */
export function filenameFromDisposition(header: string | null, fallback: string) {
  if (!header) return fallback
  const extended = /filename\*\s*=\s*([^']*)''([^;]+)/i.exec(header)
  let name: string | null = null
  if (extended) {
    try {
      name = decodeURIComponent(extended[2].trim().replace(/^"|"$/g, ""))
    } catch {
      name = null
    }
  }
  name ??= /filename\s*=\s*"([^"]+)"/i.exec(header)?.[1] ?? /filename\s*=\s*([^;]+)/i.exec(header)?.[1]?.trim() ?? null
  const safe = name?.replace(/[/\\]/g, "_").trim()
  return safe || fallback
}

async function send(path: string) {
  const headers = new Headers({ Accept: "*/*" })
  const token = getAccessToken()
  if (token) headers.set("Authorization", `Bearer ${token}`)
  try {
    return await fetch(`${apiBaseUrl()}${path}`, { headers, credentials: "include" })
  } catch {
    throw new ApiError({
      status: 0,
      code: NETWORK_ERROR,
      message: "We couldn't reach PaySplit. Check your connection and try again.",
    })
  }
}

/**
 * GETs a file (receipt PDF, statement) with the in-memory access token, refreshing it once on a
 * 401. An error reply (JSON `{"error": …}`) is thrown as an ApiError like any other API call.
 */
export async function fetchFile(path: string, fallbackName: string): Promise<FetchedFile> {
  let response = await send(path)
  if (response.status === 401 && getAccessToken()) {
    const session = await refreshAccessToken().catch(() => null)
    if (session) response = await send(path)
  }
  if (!response.ok) throw await toApiError(response)
  const blob = await response.blob()
  return { blob, filename: filenameFromDisposition(response.headers.get("Content-Disposition"), fallbackName) }
}

/** Saves a blob through a temporary object URL and `<a download>`, then releases the URL. */
export function saveFile({ blob, filename }: FetchedFile) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.rel = "noopener"
  link.style.display = "none"
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Give the browser a moment to start the download before the URL goes away.
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}

export async function downloadFile(path: string, fallbackName: string) {
  const file = await fetchFile(path, fallbackName)
  saveFile(file)
  return file
}

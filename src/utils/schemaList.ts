// Lädt die Liste der Datenbank-Schemata eines SVWS-Servers (best effort, ohne Anmeldung).

function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

// Im Dev-Server (Browser) läuft die Abfrage über den Vite-Proxy, in Electron und Produktion direkt
function canUseDevelopmentProxy(): boolean {
  if (!import.meta.env.DEV) return false
  return typeof navigator === 'undefined' || !navigator.userAgent.includes('Electron')
}

function extractNames(payload: unknown): string[] {
  if (!Array.isArray(payload)) return []
  const names = payload
    .filter(entry => !(entry && typeof entry === 'object' && (entry as { isDeactivated?: unknown }).isDeactivated === true))
    .map((entry) => {
      if (typeof entry === 'string') return entry
      if (entry && typeof entry === 'object') {
        const candidate = entry as { name?: unknown, schema?: unknown }
        if (typeof candidate.name === 'string') return candidate.name
        if (typeof candidate.schema === 'string') return candidate.schema
      }
      return ''
    })
    .map(name => name.trim())
    .filter(name => name.length > 0)
  return [...new Set(names)]
}

/** Liefert die Schema-Namen oder eine leere Liste, wenn der Server nicht erreichbar ist bzw. keine Liste liefert. */
export async function fetchSchemaList(baseUrl: string, trustSelfSigned: boolean, signal?: AbortSignal): Promise<string[]> {
  const normalized = normalizeBaseUrl(baseUrl)
  if (!normalized) return []

  try {
    let response: Response | null = null
    if (canUseDevelopmentProxy()) {
      try {
        response = await fetch('/api/svws/schemas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ baseUrl: normalized, trustSelfSigned }),
          signal,
        })
        if (response.status === 404 || response.status === 405) response = null
      } catch {
        if (signal?.aborted) return []
        response = null
      }
    }
    if (!response) {
      response = await fetch(`${normalized}/config/db/schemata`, {
        headers: { 'Accept': 'application/json' },
        signal,
      })
    }
    if (!response.ok) return []
    return extractNames(await response.json())
  } catch {
    return []
  }
}

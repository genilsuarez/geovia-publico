/** Shared links (pure, unit tested): the code, what is stored under it and what a publication may carry. */

export const MAX_BYTES = 5 * 1024 * 1024
export const MAX_DAYS = 90
export const CODE = /^[A-Za-z0-9_-]{22}$/
export const PROVIDERS_KEY = 'config:proveedores'
const SHARE_KEY = /^s:[0-9a-f]{64}$/

/** What each kind of key may hold: the content type is fixed by the kind, never taken on faith from the publisher. */
const TYPES: Record<string, string[]> = {
  html: ['text/html; charset=utf-8'],
  pdf: ['application/pdf'],
  kml: ['application/vnd.google-earth.kml+xml; charset=utf-8'],
  json: ['application/json; charset=utf-8'],
}
const ALL_TYPES = new Set(Object.values(TYPES).flat())

export interface Stored {
  ct: string
  body: string
  b64: boolean
  exp: string
}

export async function codeHash(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export const shareKey = (hash: string) => `s:${hash}`
export const allowedKey = (key: string) => SHARE_KEY.test(key) || key === PROVIDERS_KEY

/** The stored copy, or null when it is not well formed or already expired (the stored TTL is a second line of defence). */
export function parseStored(raw: string | null, now: Date): Stored | null {
  if (!raw) return null
  let data: Partial<Stored>
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data.ct !== 'string' || !ALL_TYPES.has(data.ct) || typeof data.body !== 'string' || typeof data.exp !== 'string') return null
  const exp = Date.parse(data.exp)
  if (Number.isNaN(exp) || exp <= now.getTime()) return null
  return { ct: data.ct, body: data.body, b64: data.b64 === true, exp: data.exp }
}

export interface Publication {
  key: string
  stored: Stored
  ttl: number
}

/** A publication as the backend sends it, or why it is refused. The body of a share is capped; the TTL follows its expiry. */
export function parsePublication(raw: string, now: Date): Publication | string {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw)
  } catch {
    return 'El cuerpo no es JSON.'
  }
  const { key, ct, body, b64, exp } = data
  if (typeof key !== 'string' || !allowedKey(key)) return 'Clave no permitida.'
  if (typeof ct !== 'string' || !ALL_TYPES.has(ct)) return 'Tipo de contenido no permitido.'
  if (key === PROVIDERS_KEY && ct !== 'application/json; charset=utf-8') return 'La configuración es JSON.'
  if (key !== PROVIDERS_KEY && ct === 'application/json; charset=utf-8') return 'Un enlace compartido no es JSON.'
  if (typeof body !== 'string' || body.length === 0) return 'Falta el contenido.'
  if (body.length > MAX_BYTES * 4 / 3 + 4) return 'Contenido demasiado grande.'
  if (typeof exp !== 'string' || Number.isNaN(Date.parse(exp))) return 'Falta el vencimiento.'
  const seconds = Math.floor((Date.parse(exp) - now.getTime()) / 1000)
  if (seconds < 60) return 'El vencimiento ya pasó o es demasiado cercano.'
  if (seconds > MAX_DAYS * 86400) return `El vencimiento pasa de ${MAX_DAYS} días.`
  return { key, stored: { ct, body, b64: b64 === true, exp }, ttl: seconds }
}

/** The bytes to send for a stored copy. */
export function bodyOf(stored: Stored): BodyInit {
  if (!stored.b64) return stored.body
  const binary = atob(stored.body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * Signature of a publication: header X-GeoVia-Publish = "<unix seconds>.<HMAC-SHA256 of "<seconds>\n<method>\n<payload>", base64url>" with the key
 * in the Worker secret GEOVIA_PUBLISH_SECRET. The payload is the raw body of a PUT and the `key` of a DELETE. Older or newer than the window,
 * altered or unsigned: nothing is stored or deleted.
 */
export const PUBLISH_HEADER = 'X-GeoVia-Publish'
export const WINDOW_SECONDS = 300

function base64url(bytes: ArrayBuffer): string {
  let text = ''
  for (const b of new Uint8Array(bytes)) text += String.fromCharCode(b)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sign(secret: string, seconds: number, method: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${seconds}\n${method}\n${payload}`))
  return `${seconds}.${base64url(mac)}`
}

/** Constant-time comparison: the time taken does not reveal how much of a forged signature was right. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Cheap check before reading the body: the header has the expected shape and its time is inside the window. */
export function plausible(header: string | null, nowSeconds: number): boolean {
  const match = /^(\d{1,12})\.[A-Za-z0-9_-]{43}$/.exec(header ?? '')
  return !!match && Math.abs(nowSeconds - Number(match[1])) <= WINDOW_SECONDS
}

export async function valid(secret: string, header: string | null, method: string, payload: string, nowSeconds: number): Promise<boolean> {
  if (!plausible(header, nowSeconds)) return false
  const seconds = Number((header as string).split('.')[0])
  return same(header as string, await sign(secret, seconds, method, payload))
}

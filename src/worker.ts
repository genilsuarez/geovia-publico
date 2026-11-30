/**
 * share.genil.dev: the public side of GeoVigía with the smallest possible exposure. It reads copies that the backend published (Workers KV) and
 * answers; it has no database and no path to the backend, and it stores nothing a visitor sends. Routes: src/routes.ts.
 *
 * - GET /e/{code} (report, HTML), /c/{code} (report, PDF), /t/{code} (KML for Google Earth Pro): the copy under `s:<sha256 of the code>`. An unknown,
 *   expired or revoked code gets the same 404.
 * - GET /estado and GET /acceso/proveedor (browsers of geo.genil.dev read them, so CORS for ALLOWED_ORIGINS), GET /salud.
 * - PUT and DELETE /_publicar: signed by the backend (src/signature.ts); only the keys of src/share.ts.
 */
import type { Env } from './env.ts'
import { DOMAIN, parsePublished, pick } from './provider.ts'
import { PROVIDERS_KEY, CODE, MAX_BYTES, allowedKey, bodyOf, codeHash, parsePublication, parseStored, shareKey } from './share.ts'
import { PUBLISH_HEADER, plausible, valid } from './signature.ts'
import { parseState, statusDocument } from './status.ts'

const BASE: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
}

const respond = (body: BodyInit | null, status: number, headers: Record<string, string> = {}) => new Response(body, { status, headers: { ...BASE, ...headers } })
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  respond(JSON.stringify(data), status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
const notFound = () => respond('No existe.\n', 404, { 'Content-Type': 'text/plain; charset=utf-8' })
const problem = (status: number, code: string, detail: string, headers: Record<string, string> = {}) =>
  json({ type: `urn:geovia:problem:${code}`, title: 'GeoVigía', status, detail }, status, { 'Content-Type': 'application/problem+json; charset=utf-8', ...headers })
const notAllowed = (allow: string[]) => problem(405, 'method-not-allowed', `Método no permitido; usa ${allow.join(', ')}.`, { Allow: allow.join(', ') })

/** CORS for the two documents a browser of the web reads: only the listed origins, and the answer varies by origin. */
function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin')
  const allowed = (env.ALLOWED_ORIGINS ?? 'https://geo.genil.dev').split(',').map(o => o.trim()).filter(Boolean)
  return origin && allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' }
}

async function publish(request: Request, env: Env, now: Date): Promise<Response> {
  if (!env.GEOVIA_PUBLISH_SECRET) return notFound()
  if (request.method !== 'PUT' && request.method !== 'DELETE') return notAllowed(['PUT', 'DELETE'])
  const seconds = Math.floor(now.getTime() / 1000)
  const header = request.headers.get(PUBLISH_HEADER)
  // Unsigned or stale requests are refused before reading a byte of the body.
  if (!plausible(header, seconds)) return problem(403, 'publish-signature-invalid', 'Firma inválida o vencida.')
  if (request.method === 'DELETE') {
    const key = new URL(request.url).searchParams.get('key') ?? ''
    if (!await valid(env.GEOVIA_PUBLISH_SECRET, header, 'DELETE', key, seconds)) return problem(403, 'publish-signature-invalid', 'Firma inválida o vencida.')
    if (!allowedKey(key)) return problem(400, 'publish-invalid', 'Clave no permitida.')
    await env.SHARES.delete(key)
    return respond(null, 204)
  }
  if (Number(request.headers.get('content-length') ?? '0') > MAX_BYTES * 2) return problem(413, 'publish-too-large', 'Contenido demasiado grande.')
  const body = await request.text()
  if (body.length > MAX_BYTES * 2) return problem(413, 'publish-too-large', 'Contenido demasiado grande.')
  if (!await valid(env.GEOVIA_PUBLISH_SECRET, header, 'PUT', body, seconds)) return problem(403, 'publish-signature-invalid', 'Firma inválida o vencida.')
  const publication = parsePublication(body, now)
  if (typeof publication === 'string') return problem(400, 'publish-invalid', publication)
  await env.SHARES.put(publication.key, JSON.stringify(publication.stored), { expirationTtl: publication.ttl })
  return json({ stored: publication.key, ttl: publication.ttl })
}

const TYPE_OF_ROUTE: Record<string, string> = { e: 'text/html; charset=utf-8', c: 'application/pdf', t: 'application/vnd.google-earth.kml+xml; charset=utf-8' }

async function shared(route: string, code: string, env: Env, now: Date): Promise<Response> {
  if (!CODE.test(code)) return notFound()
  const stored = parseStored(await env.SHARES.get(shareKey(await codeHash(code))), now)
  if (!stored || stored.ct !== TYPE_OF_ROUTE[route]) return notFound()
  const extra: Record<string, string> = { 'Content-Type': stored.ct }
  if (route === 'c') extra['Content-Disposition'] = 'inline; filename="informe.pdf"'
  if (route === 't') extra['Content-Security-Policy'] = BASE['Content-Security-Policy']
  return respond(bodyOf(stored), 200, extra)
}

export async function handle(request: Request, env: Env, now = new Date()): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname
  if (path === '/_publicar') return publish(request, env, now)
  const read = path === '/estado' || path === '/acceso/proveedor' || path === '/salud' || /^\/[ect]\/[^/]+$/.test(path)
  if (!read) return notFound()
  if (request.method !== 'GET') return notAllowed(['GET'])
  if (path === '/salud') return json({ status: 'ok' })
  if (path === '/estado') return json(statusDocument(parseState(await env.ESTADO?.get('estado'), now), now), 200, cors(request, env))
  if (path === '/acceso/proveedor') {
    const domain = (url.searchParams.get('dominio') ?? '').trim().toLowerCase()
    if (domain && !DOMAIN.test(domain)) return problem(400, 'validation', 'dominio: debe ser un nombre de dominio como example.com', cors(request, env))
    const published = parsePublished(parseStored(await env.SHARES.get(PROVIDERS_KEY), now)?.body ?? null)
    if (!published) return problem(404, 'provider-not-found', 'No hay un proveedor de identidad disponible.', cors(request, env))
    return json(pick(published, domain), 200, cors(request, env))
  }
  const [, route, code] = path.split('/')
  return shared(route, code, env, now)
}

export default { fetch: (request: Request, env: Env) => handle(request, env) }

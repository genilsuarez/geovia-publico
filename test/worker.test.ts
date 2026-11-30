import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ROUTES } from '../src/routes.ts'
import { codeHash } from '../src/share.ts'
import { PUBLISH_HEADER, sign } from '../src/signature.ts'
import { handle } from '../src/worker.ts'
import { CODE, NOW, SECRET, env } from './helpers.ts'

const html = 'text/html; charset=utf-8'
const expires = new Date(NOW.getTime() + 7 * 86400_000).toISOString()
const seconds = Math.floor(NOW.getTime() / 1000)
const get = (path: string, e = env(), headers: Record<string, string> = {}) => handle(new Request(`https://share.genil.dev${path}`, { headers }), e, NOW)

async function signed(method: 'PUT' | 'DELETE', payload: string, key?: string, at = seconds) {
  const url = method === 'DELETE' ? `https://share.genil.dev/_publicar?key=${encodeURIComponent(key ?? payload)}` : 'https://share.genil.dev/_publicar'
  return new Request(url, { method, body: method === 'PUT' ? payload : null, headers: { [PUBLISH_HEADER]: await sign(SECRET, at, method, payload) } })
}
async function put(e: ReturnType<typeof env>, body: Record<string, unknown>) {
  return handle(await signed('PUT', JSON.stringify(body)), e, NOW)
}

test('una copia publicada se abre con su código y con las defensas puestas', async () => {
  const e = env()
  const key = `s:${await codeHash(CODE)}`
  const res = await put(e, { key, ct: html, body: '<h1>Informe</h1>', exp: expires })
  assert.equal(res.status, 200)
  assert.equal(e.SHARES.data.get(key)?.ttl, 7 * 86400)
  const open = await get(`/e/${CODE}`, e)
  assert.equal(open.status, 200)
  assert.equal(await open.text(), '<h1>Informe</h1>')
  assert.equal(open.headers.get('content-type'), html)
  assert.match(open.headers.get('content-security-policy') ?? '', /default-src 'none'/)
  assert.equal(open.headers.get('cache-control'), 'no-store')
  assert.equal(open.headers.get('referrer-policy'), 'no-referrer')
  assert.match(open.headers.get('x-robots-tag') ?? '', /noindex/)
})

test('un código desconocido, vencido, mal formado o de otra ruta da el mismo 404', async () => {
  const e = env()
  const key = `s:${await codeHash(CODE)}`
  await put(e, { key, ct: html, body: 'x', exp: expires })
  const bodies = new Set<string>()
  for (const path of [`/e/${'Z'.repeat(22)}`, '/e/corto', `/e/${CODE}/extra`, `/c/${CODE}`, `/t/${CODE}`, '/otra']) {
    const res = await get(path, e)
    assert.equal(res.status, 404, path)
    bodies.add(await res.text())
  }
  e.SHARES.data.set(key, { value: JSON.stringify({ ct: html, body: 'x', exp: new Date(NOW.getTime() - 1000).toISOString() }) })
  const expired = await get(`/e/${CODE}`, e)
  assert.equal(expired.status, 404)
  bodies.add(await expired.text())
  assert.equal(bodies.size, 1)
})

test('el PDF va por /c/ y el KML por /t/ con su tipo', async () => {
  const e = env()
  const key = `s:${await codeHash(CODE)}`
  await put(e, { key, ct: 'application/pdf', body: btoa('%PDF-1.4'), b64: true, exp: expires })
  const pdf = await get(`/c/${CODE}`, e)
  assert.equal(pdf.status, 200)
  assert.equal(pdf.headers.get('content-type'), 'application/pdf')
  assert.equal(await pdf.text(), '%PDF-1.4')
  await put(e, { key, ct: 'application/vnd.google-earth.kml+xml; charset=utf-8', body: '<kml/>', exp: expires })
  const kml = await get(`/t/${CODE}`, e)
  assert.equal(kml.headers.get('content-type'), 'application/vnd.google-earth.kml+xml; charset=utf-8')
})

test('solo GET: lo demás da 405 con Allow', async () => {
  for (const path of ['/estado', '/salud', '/acceso/proveedor', `/e/${CODE}`]) {
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD', 'PATCH']) {
      const res = await handle(new Request(`https://share.genil.dev${path}`, { method }), env(), NOW)
      assert.equal(res.status, 405, `${method} ${path}`)
      assert.equal(res.headers.get('allow'), 'GET')
    }
  }
  const res = await handle(new Request('https://share.genil.dev/_publicar', { method: 'GET' }), env(), NOW)
  assert.equal(res.status, 405)
  assert.equal(res.headers.get('allow'), 'PUT, DELETE')
})

test('publicar sin firma, con firma ajena o vencida: 403 y no se guarda nada', async () => {
  const e = env()
  const body = JSON.stringify({ key: `s:${'a'.repeat(64)}`, ct: html, body: 'x', exp: expires })
  const unsigned = await handle(new Request('https://share.genil.dev/_publicar', { method: 'PUT', body }), e, NOW)
  assert.equal(unsigned.status, 403)
  const foreign = new Request('https://share.genil.dev/_publicar', { method: 'PUT', body, headers: { [PUBLISH_HEADER]: await sign('otra-llave-distinta-1234', seconds, 'PUT', body) } })
  assert.equal((await handle(foreign, e, NOW)).status, 403)
  const stale = await signed('PUT', body, undefined, seconds - 1000)
  assert.equal((await handle(stale, e, NOW)).status, 403)
  const altered = new Request('https://share.genil.dev/_publicar', { method: 'PUT', body: body + ' ', headers: { [PUBLISH_HEADER]: await sign(SECRET, seconds, 'PUT', body) } })
  assert.equal((await handle(altered, e, NOW)).status, 403)
  const swapped = new Request(`https://share.genil.dev/_publicar?key=${encodeURIComponent(body)}`, { method: 'DELETE', headers: { [PUBLISH_HEADER]: await sign(SECRET, seconds, 'PUT', body) } })
  assert.equal((await handle(swapped, e, NOW)).status, 403)
  assert.equal(e.SHARES.data.size, 0)
})

test('sin la llave configurada la ruta de publicación no existe', async () => {
  const e = env({ GEOVIA_PUBLISH_SECRET: undefined })
  assert.equal((await handle(await signed('PUT', '{}'), e, NOW)).status, 404)
})

test('revocar borra la copia; una clave no permitida se rechaza', async () => {
  const e = env()
  const key = `s:${await codeHash(CODE)}`
  await put(e, { key, ct: html, body: 'x', exp: expires })
  assert.equal((await handle(await signed('DELETE', key), e, NOW)).status, 204)
  assert.equal((await get(`/e/${CODE}`, e)).status, 404)
  assert.equal((await handle(await signed('DELETE', 'estado'), e, NOW)).status, 400)
})

test('una publicación con clave o tipo no permitidos se rechaza (400)', async () => {
  const e = env()
  assert.equal((await put(e, { key: 'estado', ct: html, body: 'x', exp: expires })).status, 400)
  assert.equal((await put(e, { key: `s:${'a'.repeat(64)}`, ct: 'text/javascript', body: 'x', exp: expires })).status, 400)
  assert.equal(e.SHARES.data.size, 0)
})

test('/estado sale de las ventanas de KV y lo leen los navegadores de geo.genil.dev', async () => {
  const e = env()
  e.ESTADO!.data.set('estado', { value: JSON.stringify({ ventanas: [{ desde: new Date(NOW.getTime() - 60_000).toISOString(), hasta: new Date(NOW.getTime() + 3600_000).toISOString(), mensaje: 'Respaldo' }] }) })
  const res = await get('/estado', e, { Origin: 'https://geo.genil.dev' })
  assert.equal(res.status, 200)
  assert.equal((await res.json() as { estado: string }).estado, 'mantenimiento')
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://geo.genil.dev')
  const other = await get('/estado', e, { Origin: 'https://malo.example' })
  assert.equal(other.headers.get('access-control-allow-origin'), null)
})

test('/acceso/proveedor elige por dominio desde la copia publicada y valida el dominio', async () => {
  const e = env()
  const providers = [{ code: 'omnit', name: 'Omnit', authority: 'a', issuer: 'i', apiAppId: 'app', webClientId: 'w', mobileClientId: 'm', emailDomains: ['omnit.cl'], isDefault: true }]
  assert.equal((await get('/acceso/proveedor', e)).status, 404)
  await put(e, { key: 'config:proveedores', ct: 'application/json; charset=utf-8', body: JSON.stringify({ providers, showVersion: false }), exp: expires })
  const res = await get('/acceso/proveedor?dominio=omnit.cl', e)
  assert.equal(res.status, 200)
  assert.equal((await res.json() as { code: string }).code, 'omnit')
  assert.equal((await get('/acceso/proveedor?dominio=no%20es%20dominio', e)).status, 400)
})

test('/salud responde y la lista de rutas es la que el registro conoce', async () => {
  assert.deepEqual(await (await get('/salud')).json(), { status: 'ok' })
  assert.equal(ROUTES.length, 8)
})

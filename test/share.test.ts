import assert from 'node:assert/strict'
import { test } from 'node:test'

import { MAX_BYTES, allowedKey, bodyOf, codeHash, parsePublication, parseStored } from '../src/share.ts'
import { NOW } from './helpers.ts'

const html = 'text/html; charset=utf-8'
const future = (days: number) => new Date(NOW.getTime() + days * 86400_000).toISOString()
const publish = (extra: Record<string, unknown>) => JSON.stringify({ key: `s:${'a'.repeat(64)}`, ct: html, body: '<p>x</p>', exp: future(7), ...extra })

test('el código se guarda como huella SHA-256', async () => {
  assert.equal(await codeHash('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

test('solo se aceptan las claves de enlaces y la configuración de proveedores', () => {
  assert.ok(allowedKey(`s:${'0'.repeat(64)}`) && allowedKey('config:proveedores'))
  for (const key of ['estado', 's:abc', `s:${'G'.repeat(64)}`, 'config:otra', '', `x${'s:' + '0'.repeat(64)}`]) assert.equal(allowedKey(key), false, key)
})

test('una publicación válida lleva su vencimiento como TTL', () => {
  const result = parsePublication(publish({}), NOW)
  assert.ok(typeof result !== 'string')
  assert.equal(result.ttl, 7 * 86400)
  assert.equal(result.stored.ct, html)
})

test('una publicación mala se rechaza con su motivo', () => {
  for (const [name, extra] of Object.entries({
    clave: { key: 'estado' }, tipo: { ct: 'text/javascript' }, sinCuerpo: { body: '' }, sinVencimiento: { exp: 'mañana' },
    vencido: { exp: future(-1) }, muyPronto: { exp: new Date(NOW.getTime() + 10_000).toISOString() }, muyLargo: { exp: future(91) },
    enorme: { body: 'x'.repeat(MAX_BYTES * 2) }, jsonEnUnEnlace: { ct: 'application/json; charset=utf-8' },
    htmlEnConfig: { key: 'config:proveedores' },
  })) assert.equal(typeof parsePublication(publish(extra), NOW), 'string', name)
  assert.equal(typeof parsePublication('no json', NOW), 'string')
})

test('la configuración de proveedores es JSON y los enlaces no', () => {
  const ok = parsePublication(publish({ key: 'config:proveedores', ct: 'application/json; charset=utf-8', body: '{"providers":[]}' }), NOW)
  assert.ok(typeof ok !== 'string')
})

test('una copia vencida o mal formada no se entrega', () => {
  const stored = JSON.stringify({ ct: html, body: 'x', exp: future(1) })
  assert.ok(parseStored(stored, NOW))
  assert.equal(parseStored(stored, new Date(NOW.getTime() + 2 * 86400_000)), null)
  assert.equal(parseStored('no json', NOW), null)
  assert.equal(parseStored(JSON.stringify({ ct: 'text/javascript', body: 'x', exp: future(1) }), NOW), null)
  assert.equal(parseStored(null, NOW), null)
})

test('un PDF guardado en base64 vuelve a sus bytes', () => {
  const bytes = bodyOf({ ct: 'application/pdf', body: btoa('%PDF-1.4'), b64: true, exp: future(1) }) as Uint8Array
  assert.equal(new TextDecoder().decode(bytes), '%PDF-1.4')
})

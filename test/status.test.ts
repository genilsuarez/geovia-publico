import assert from 'node:assert/strict'
import { test } from 'node:test'

import { pick, parsePublished } from '../src/provider.ts'
import { parseState, statusDocument } from '../src/status.ts'
import { NOW } from './helpers.ts'

test('sin ventanas el estado es operativo y no trae nada más que el estado', () => {
  assert.deepEqual(statusDocument(parseState(null, NOW), NOW), { estado: 'operativo', proxima: null })
  assert.deepEqual(statusDocument(parseState('no json', NOW), NOW), { estado: 'operativo', proxima: null })
})

test('con una ventana activa trae hasta y mensaje, y la próxima', () => {
  const raw = JSON.stringify({ ventanas: [
    { desde: '2026-12-01T11:00:00Z', hasta: '2026-12-01T13:00:00Z', mensaje: 'Respaldo' },
    { desde: '2026-12-02T03:00:00Z', hasta: '2026-12-02T04:00:00Z', mensaje: '' },
  ] })
  const doc = statusDocument(parseState(raw, NOW), NOW)
  assert.equal(doc.estado, 'mantenimiento')
  assert.equal(doc.hasta, '2026-12-01T13:00:00.000Z')
  assert.equal(doc.mensaje, 'Respaldo')
  assert.deepEqual(Object.keys(doc).sort(), ['estado', 'hasta', 'mensaje', 'proxima'])
})

const provider = (code: string, extra = {}) => ({ code, name: code, authority: 'a', issuer: 'i', apiAppId: `app-${code}`, webClientId: 'w', mobileClientId: 'm', emailDomains: [], isDefault: false, ...extra })

test('el proveedor se elige por el dominio del correo, con uno por defecto, sin listar los otros', () => {
  const published = parsePublished(JSON.stringify({ providers: [provider('mock'), provider('omnit', { isDefault: true, emailDomains: ['omnit.cl'] })], showVersion: true }))
  assert.ok(published)
  assert.equal(pick(published, 'omnit.cl').code, 'omnit')
  assert.equal(pick(published, 'otro.cl').code, 'omnit')
  assert.equal(pick(published, '').code, 'omnit')
  const answer = pick(published, 'omnit.cl')
  assert.deepEqual(answer.scopes, ['api://app-omnit/GeoVia.Read', 'api://app-omnit/GeoVia.Import'])
  assert.equal(answer.multiple, true)
  assert.equal(answer.showVersion, true)
  assert.ok(!('emailDomains' in answer))
})

test('una lista vacía o rota no es una configuración', () => {
  assert.equal(parsePublished(null), null)
  assert.equal(parsePublished('{"providers":[]}'), null)
  assert.equal(parsePublished('no json'), null)
})

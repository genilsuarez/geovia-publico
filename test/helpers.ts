import type { Env, KV } from '../src/env.ts'

export class MemoryKV implements KV {
  data = new Map<string, { value: string; ttl?: number }>()
  async get(key: string) { return this.data.get(key)?.value ?? null }
  async put(key: string, value: string, options?: { expirationTtl?: number }) { this.data.set(key, { value, ttl: options?.expirationTtl }) }
  async delete(key: string) { this.data.delete(key) }
}

export const SECRET = 'a-secret-of-at-least-16-chars'
export const NOW = new Date('2026-12-01T12:00:00Z')
export const CODE = 'AbCdEfGhIjKlMnOpQrStUv'
export const env = (extra: Partial<Env> = {}): Env & { SHARES: MemoryKV } => ({ SHARES: new MemoryKV(), ESTADO: new MemoryKV(), GEOVIA_PUBLISH_SECRET: SECRET, ...extra }) as Env & { SHARES: MemoryKV }

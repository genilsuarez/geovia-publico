/**
 * Which identity provider a client signs in with (GET /acceso/proveedor). The backend publishes the list once (`config:proveedores`: the public
 * identifiers of Entra, never a secret) and this picks from it by the e-mail DOMAIN, as the API did: without a domain, or one no provider
 * claims, the default; it never lists the other providers or any company.
 */
export interface Provider {
  code: string
  name: string
  authority: string
  issuer: string
  apiAppId: string
  webClientId: string
  mobileClientId: string
  emailDomains: string[]
  isDefault: boolean
}
export interface Published { providers: Provider[]; showVersion: boolean }

export const DOMAIN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/

export function parsePublished(raw: string | null): Published | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as Partial<Published>
    return Array.isArray(data.providers) && data.providers.length ? { providers: data.providers, showVersion: data.showVersion === true } : null
  } catch {
    return null
  }
}

export function pick(published: Published, domain: string): Record<string, unknown> {
  const chosen = published.providers.find(p => domain && p.emailDomains.includes(domain)) ?? published.providers.find(p => p.isDefault) ?? published.providers[0]
  return {
    code: chosen.code, name: chosen.name, authority: chosen.authority, issuer: chosen.issuer,
    apiAppId: chosen.apiAppId, webClientId: chosen.webClientId, mobileClientId: chosen.mobileClientId,
    scopes: [`api://${chosen.apiAppId}/GeoVia.Read`, `api://${chosen.apiAppId}/GeoVia.Import`],
    multiple: published.providers.length > 1, showVersion: published.showVersion,
  }
}

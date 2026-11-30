/**
 * The maintenance state at the edge, read from Workers KV (key `estado`: {"ventanas": [{desde, hasta, mensaje}]} in UTC, written by
 * scripts/maintenance.sh of the backend). Pure and unit tested. Anything unreadable counts as «no window»: the answer never blocks by mistake.
 */
interface Window { desde: string; hasta: string; mensaje: string }
export interface State { ventanas: Window[] }

const DEFAULT_MESSAGE = 'Estamos haciendo mantenimiento del servidor de GeoVigía.'
const validTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export function parseState(raw: string | null | undefined, now: Date): State {
  if (!raw) return { ventanas: [] }
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return { ventanas: [] }
  }
  const list = (data as { ventanas?: unknown })?.ventanas
  if (!Array.isArray(list)) return { ventanas: [] }
  const ventanas = list
    .filter((w): w is Window => validTime(w?.desde) && validTime(w?.hasta) && Date.parse(w.desde) < Date.parse(w.hasta))
    .filter(w => Date.parse(w.hasta) > now.getTime())
    .map(w => ({ desde: new Date(w.desde).toISOString(), hasta: new Date(w.hasta).toISOString(),
                 mensaje: typeof w.mensaje === 'string' && w.mensaje.trim() ? w.mensaje.trim() : DEFAULT_MESSAGE }))
    .sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde))
  return { ventanas }
}

/** The body of GET /estado: only the state, never data. Same shape the web already reads. */
export function statusDocument(state: State, now: Date): Record<string, unknown> {
  const t = now.getTime()
  const active = state.ventanas.filter(w => Date.parse(w.desde) <= t && t < Date.parse(w.hasta)).sort((a, b) => Date.parse(b.hasta) - Date.parse(a.hasta))[0]
  const upcoming = state.ventanas.find(w => Date.parse(w.desde) > t)
  return {
    estado: active ? 'mantenimiento' : 'operativo',
    ...(active ? { hasta: active.hasta, mensaje: active.mensaje } : {}),
    proxima: upcoming ? { desde: upcoming.desde, hasta: upcoming.hasta, mensaje: upcoming.mensaje } : null,
  }
}

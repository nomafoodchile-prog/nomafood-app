'use client'
import { supabase } from '@/lib/supabase/client'
import { borradores, borrarBorrador, guardarBorrador, guardarLectura, leerLectura, type Borrador } from './almacen'

export class SinConexion extends Error { constructor() { super('Sin conexión. Reintenta cuando tengas señal.') } }
const esRed = (m: string) => /fetch|network|load failed|timeout/i.test(m)

export async function usuario() { return (await supabase.auth.getSession()).data.session?.user.id || '' }
export async function rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!navigator.onLine) throw new SinConexion()
  const { data, error } = await supabase.rpc(fn, args)
  if (error) { if (!error.code && esRed(error.message)) throw new SinConexion(); throw new Error(error.message) }
  return data as T
}
// Lectura con respaldo: sin señal muestra lo último visto por ESTE usuario.
export async function leer<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<{ data: T; guardado: boolean }> {
  const k = `${await usuario()}:${fn}:${JSON.stringify(args)}`
  try { const data = await rpc<T>(fn, args); guardarLectura(k, data); return { data, guardado: false } }
  catch (e) { if (e instanceof SinConexion) { const v = await leerLectura(k); if (v !== undefined) return { data: v as T, guardado: true } } throw e }
}

export async function enviar(url: string, body: FormData | object) {
  let r: Response
  try { r = await fetch(url, body instanceof FormData ? { method: 'POST', body } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) } catch { throw new SinConexion() }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) { if (r.status === 502 || r.status === 504) throw new SinConexion(); throw new Error(d.error || 'No se pudo completar') }
  return d
}

// Los tres pasos son idempotentes: repetirlos tras un corte no duplica nada.
export async function sincronizar(b: Borrador) {
  const v = await rpc<{ id: string }>('ven_visita_iniciar', { p: { actividad_id: b.actividad_id, cliente_id: b.cliente_id, tipo: b.tipo, idem_key: b.clave, iniciada_at: b.iniciada_at, lat: b.lat, lng: b.lng, precision_m: b.precision_m } })
  if (!b.listo || !b.foto) return null
  const fd = new FormData()
  fd.append('actividad_id', v.id); fd.append('file', b.foto, 'visita.jpg'); fd.append('metodo', b.foto_metodo || 'camara_sistema'); fd.append('capturada_at', b.foto_at || '')
  if (b.lat != null) { fd.append('lat', String(b.lat)); fd.append('lng', String(b.lng)) }
  await enviar('/api/portal/ventas/evidencia', fd)
  const r = await rpc('ven_visita_finalizar', { p: { actividad_id: v.id, resultado: b.resultado, observaciones: b.observaciones, objeciones: b.objeciones, ofrecidos: b.ofrecidos, interes: b.interes, muestras: b.muestras,
    proxima: b.prox_fecha ? { tipo: b.prox_tipo, fecha: new Date(b.prox_fecha).toISOString() } : null } })
  await borrarBorrador(b.clave)
  return r
}
let corriendo = false
export async function sincronizarPendientes() {
  if (corriendo || !navigator.onLine) return 0
  corriendo = true; let n = 0
  try {
    for (const b of (await borradores(await usuario())).filter(x => x.listo)) {
      try { await sincronizar(b); n++ } catch (e) { if (e instanceof SinConexion) break; await guardarBorrador({ ...b, error: (e as Error).message }) }
    }
  } finally { corriendo = false }
  if (n) window.dispatchEvent(new Event('ventas:sync'))
  return n
}

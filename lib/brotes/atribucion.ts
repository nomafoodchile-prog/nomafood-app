// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Parser de atribución WooCommerce (Bloque B). PURO, sin I/O.
//
//  NO modifica /api/minorista/pedido ni la web productiva. Es una función que,
//  DADO el payload de un pedido WooCommerce (incl. Order Attribution nativo de
//  WooCommerce 8.5+ o UTM propagados), extrae el contrato de atribución del CRM.
//
//  Reglas duras (gerencia):
//   • NO contar un pedido como venta hasta verificar el PAGO. `pago_verificado`
//     solo es true para estados pagados reales; 'cancelled'/'refunded'/'failed'
//     → false (atención al riesgo "cancelado falso": un cancelado NO comisiona).
//   • Separar origen ANALÍTICO (optimizar) de ELEGIBILIDAD económica (comisionar).
//   • Idempotencia por evento (anti-duplicados / fuera de orden): `evento_key`.
//   • NO atribuir ventas históricas sin evidencia.
// ════════════════════════════════════════════════════════════════════════

export interface AtribucionWoo {
  evento_key: string | null         // wc:<order_id>:<status> — idempotencia
  evento_ts: string | null
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  utm_content: string | null
  utm_term: string | null
  gclid: string | null
  fbclid: string | null
  ctwa_clid: string | null
  visitor_id: string | null
  origen_analitico: string | null   // tipo de fuente (utm/organic/referral/typein/admin)
  pago_verificado: boolean
  estado_atribucion: 'verificada' | 'pendiente' | 'desconocida' | 'rechazada'
  evidencia: Record<string, unknown>
}

// Estados WooCommerce que cuentan como PAGO verificado (no inventar; lista explícita).
const ESTADOS_PAGADOS = ['processing', 'completed', 'pagado', 'paid']
// Estados que explícitamente NO son venta (riesgo "cancelado falso").
const ESTADOS_NO_VENTA = ['cancelled', 'canceled', 'cancelado', 'refunded', 'failed', 'trash']
// Estados en espera de pago: no son venta aún, pero podrían serlo (no "rechazada").
const ESTADOS_EN_ESPERA = ['pending', 'on-hold', 'checkout-draft', 'pendiente']

function s(v: unknown): string | null {
  const t = v == null ? '' : String(v).trim()
  return t ? t : null
}

/** Lee meta_data de WooCommerce (array {key,value}) a un mapa plano. */
function metaMap(payload: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  const md = payload.meta_data
  if (Array.isArray(md)) {
    for (const m of md as { key?: string; value?: unknown }[]) {
      if (m && m.key) out[m.key] = m.value == null ? '' : String(m.value)
    }
  }
  return out
}

/**
 * Extrae la atribución del payload. Prioridad de fuentes:
 *  1) payload.atribucion (objeto explícito que el webhook puede enviar)
 *  2) meta_data con claves nativas de WooCommerce Order Attribution
 *     (_wc_order_attribution_utm_source, …)
 *  3) campos utm_* sueltos en el payload
 */
export function parseAtribucionWoo(payload: Record<string, unknown>): AtribucionWoo {
  const a = (payload.atribucion as Record<string, unknown>) || {}
  const meta = metaMap(payload)
  // WooCommerce Order Attribution: utm → `_wc_order_attribution_utm_<k>`, otros → `_wc_order_attribution_<k>`.
  const wc = (k: string) => s(meta[`_wc_order_attribution_utm_${k}`]) ?? s(meta[`_wc_order_attribution_${k}`])
  const pick = (k: string) =>
    s(a[k]) ?? wc(k) ?? s((payload as Record<string, unknown>)[`utm_${k}`]) ?? s((payload as Record<string, unknown>)[k])

  const estado = String(payload.estado || payload.status || '').toLowerCase()
  const esNoVenta = ESTADOS_NO_VENTA.includes(estado)
  const pago_verificado = ESTADOS_PAGADOS.includes(estado) && !esNoVenta

  const orderId = s(payload.wc_order_id) ?? s(payload.id) ?? s(payload.numero)
  const evento_key = orderId ? `wc:${orderId}:${estado || 'sin_estado'}` : null

  const utm_source = pick('source')
  const sourceType = s(a.source_type) ?? wc('source_type')

  // estado de atribución (para comisionar): verificada solo si hay pago + algún origen
  let estado_atribucion: AtribucionWoo['estado_atribucion']
  if (esNoVenta) estado_atribucion = 'rechazada'
  else if (!pago_verificado) estado_atribucion = 'pendiente'
  else if (utm_source || pick('campaign') || s(a.gclid) || s(a.fbclid)) estado_atribucion = 'verificada'
  else estado_atribucion = 'desconocida'  // pago ok pero sin origen demostrable → NO comisiona automático

  return {
    evento_key,
    evento_ts: s(payload.updated_at) ?? s(payload.date_modified) ?? new Date().toISOString(),
    utm_source,
    utm_medium: pick('medium'),
    utm_campaign: pick('campaign'),
    utm_content: pick('content'),
    utm_term: pick('term'),
    gclid: s(a.gclid) ?? s((payload as Record<string, unknown>).gclid),
    fbclid: s(a.fbclid) ?? s((payload as Record<string, unknown>).fbclid),
    ctwa_clid: s(a.ctwa_clid) ?? s((payload as Record<string, unknown>).ctwa_clid),
    visitor_id: s(a.visitor_id) ?? s((payload as Record<string, unknown>).visitor_id) ?? wc('session_entry'),
    origen_analitico: sourceType || (utm_source ? 'utm' : null),
    pago_verificado,
    estado_atribucion,
    evidencia: { estado, source_type: sourceType, tiene_meta: Object.keys(meta).length > 0 },
  }
}

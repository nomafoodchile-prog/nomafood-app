import type { createServerClient } from '@/lib/supabase/server'
import { parseAtribucionWoo } from './atribucion'
import { claveIdentidad, origenEsDelSocio } from './ventas'

// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — LADO RECEPTOR del motor de origen (Pieza 1), en la Central.
//
//  Guarda en crm_atribucion el origen de un pedido minorista (WooCommerce) a
//  partir de lo que mande la web (WooCommerce Order Attribution nativo, un
//  objeto `atribucion` explícito, o campos utm_* sueltos). Ver el contrato de
//  datos en docs del CRM.
//
//  REGLA DE ORO: es BEST-EFFORT y NUNCA debe romper el flujo del pedido. Si las
//  tablas crm_* todavía no están aplicadas (migraciones 0004/0007) o algo falla,
//  se registra un warning y se sigue: el pedido ya quedó guardado igual.
//  Idempotente por `evento_key` (wc:<order_id>:<estado>), anti-duplicados.
// ════════════════════════════════════════════════════════════════════════

type DB = ReturnType<typeof createServerClient>

interface PedidoMin {
  id: string
  total?: number | null
  created_at?: string | null
  cliente_nombre?: string | null
  cliente_email?: string | null
  cliente_telefono?: string | null
}

/**
 * Captura y persiste la atribución de un pedido minorista. No lanza nunca.
 * @returns true si guardó, false si lo omitió (tabla ausente o sin datos).
 */
export async function registrarAtribucionMinorista(
  db: DB, pedido: PedidoMin, payload: Record<string, unknown>,
): Promise<boolean> {
  try {
    const a = parseAtribucionWoo(payload)
    // Origen "legible" para la capa de lectura (datos.ts): la fuente UTM manda.
    const origen = a.utm_source || a.origen_analitico || null
    const clave = claveIdentidad({
      email: pedido.cliente_email, telefono: pedido.cliente_telefono, nombre: pedido.cliente_nombre,
    }) || `min:${pedido.id}`
    // Económico: solo cuenta para el socio si el pago está verificado y el origen
    // cae en los canales de pauta del socio. "Desconocido" NO comisiona.
    const atribuidoSocio = a.estado_atribucion === 'verificada' && origenEsDelSocio(origen)

    const fila = {
      clave_identidad: clave,
      minorista_pedido_id: pedido.id,
      origen,
      es_cliente_nuevo: false,              // la 1ª compra se determina en datos.ts
      atribuido_al_socio: atribuidoSocio,
      revisado: false,
      monto: Number(pedido.total) || 0,
      fecha: pedido.created_at ? String(pedido.created_at).slice(0, 10) : null,
      utm_source: a.utm_source, utm_medium: a.utm_medium, utm_campaign: a.utm_campaign,
      utm_content: a.utm_content, utm_term: a.utm_term,
      gclid: a.gclid, fbclid: a.fbclid, ctwa_clid: a.ctwa_clid, visitor_id: a.visitor_id,
      origen_analitico: a.origen_analitico, pago_verificado: a.pago_verificado,
      estado_atribucion: a.estado_atribucion, evento_key: a.evento_key, evento_ts: a.evento_ts,
      evidencia: a.evidencia as Record<string, unknown>,
    }

    const { error } = a.evento_key
      ? await db.from('crm_atribucion').upsert(fila, { onConflict: 'evento_key' })
      : await db.from('crm_atribucion').insert(fila)
    if (error) { console.warn('[brotes/atribucion] no se guardó la atribución:', error.message); return false }
    return true
  } catch (e) {
    console.warn('[brotes/atribucion] captura omitida (no rompe el pedido):', (e as Error)?.message)
    return false
  }
}

// lib/whatsapp/datos.ts
// Capa de DATOS del auto-respondedor de WhatsApp (solo lectura de pedidos +
// escritura de alertas internas y log de comunicaciones). Separada del cerebro
// (responder.ts) para que el cerebro sea puro y testeable sin BD.
//
// SEGURIDAD: solo LEE minorista_pedidos; solo ESCRIBE en `notificaciones`
// (alertas internas, mismo mecanismo que el agente) y en
// `minorista_comunicaciones` (bitácora). NUNCA modifica pedidos ni dinero.

import type { SupabaseClient } from '@supabase/supabase-js'
import { normalizarTelefonoCL } from '@/lib/whatsapp'
import type { PedidoResumen, Respuesta } from '@/lib/whatsapp/responder'

type Row = Record<string, unknown>
const S = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const N = (v: unknown) => { const n = Number(v); return Number.isNaN(n) ? null : n }

const MARCA_BROTES = 'Brotes Asiáticos'

// Compara dos teléfonos chilenos por los últimos 8 dígitos (el tramo único del
// número móvil), tolerando formatos distintos (+56 9 .., 9.., etc.).
function mismoTelefono(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizarTelefonoCL(a)
  const nb = normalizarTelefonoCL(b)
  if (!na || !nb) return false
  if (na === nb) return true
  return na.slice(-8) === nb.slice(-8)
}

/**
 * Busca el pedido minorista más reciente de Brotes asociado al teléfono del
 * cliente (el de WhatsApp). Trae pedidos recientes y los compara en memoria
 * para tolerar formatos de teléfono distintos (el match por SQL fallaría).
 * Devuelve null si no hay pedido o si la consulta falla (gotcha PostgREST:
 * ante error no asumimos que exista).
 */
export async function buscarPedidoPorTelefono(
  db: SupabaseClient,
  telefono: string
): Promise<PedidoResumen | null> {
  // Solo columnas probadas que existen (ver app/api/minorista/pedido/route.ts).
  const { data, error } = await db
    .from('minorista_pedidos')
    .select('id, numero, estado, created_at, total, cliente_nombre, cliente_telefono, marca')
    .order('created_at', { ascending: false })
    .limit(300)

  if (error || !data) return null

  const rows = (data as Row[]).filter(r => {
    const marca = S(r.marca)
    // Marca-consciente: solo Brotes (si la marca viene vacía, la incluimos:
    // el endpoint minorista por defecto guarda 'Brotes Asiáticos').
    return marca === '' || marca === MARCA_BROTES
  })

  const match = rows.find(r => mismoTelefono(S(r.cliente_telefono), telefono))
  if (!match) return null

  return {
    numero: S(match.numero) || S(match.id).slice(0, 8),
    estado: S(match.estado) || 'nuevo',
    created_at: S(match.created_at) || null,
    total: N(match.total),
    cliente_nombre: S(match.cliente_nombre) || null,
  }
}

/**
 * Registra una alerta interna de "atender por persona" reutilizando el mismo
 * mecanismo del agente (tabla `notificaciones`, dedup por `clave`). No re-crea
 * una alerta que ya está abierta para el mismo teléfono.
 *
 * Importante: `notificaciones.ref_id` es UUID → usamos el id del pedido cuando
 * existe, o null (nunca el teléfono, que no es UUID).
 */
export async function registrarAlertaHumano(
  db: SupabaseClient,
  args: { telefono: string; mensaje: string; pedido?: PedidoResumen | null; motivo?: string }
): Promise<boolean> {
  const tel = normalizarTelefonoCL(args.telefono) || S(args.telefono)
  const clave = `wa:${tel}` // una alerta abierta por cliente a la vez

  // Dedup: ¿ya hay una alerta abierta (no resuelta) para este cliente?
  const { data: existing } = await db
    .from('notificaciones')
    .select('id')
    .eq('clave', clave)
    .neq('estado', 'resuelta')
    .limit(1)
  if (existing && (existing as Row[]).length) return false

  // notificaciones.ref_id es UUID; el pedido se identifica por su N° dentro del
  // mensaje, así que dejamos ref_id en null (no metemos texto en columna UUID).
  const refId: string | null = null
  const titulo = args.pedido
    ? `WhatsApp Brotes: cliente del pedido N° ${args.pedido.numero} necesita atención`
    : 'WhatsApp Brotes: cliente necesita atención de una persona'

  const mensaje =
    `Teléfono: ${tel}. ` +
    (args.motivo ? `Motivo: ${args.motivo}. ` : '') +
    `Último mensaje del cliente: "${S(args.mensaje).slice(0, 300)}".` +
    (args.pedido ? ` Pedido N° ${args.pedido.numero} (estado: ${args.pedido.estado}).` : '')

  const { error } = await db.from('notificaciones').insert({
    tipo: 'whatsapp_handoff',
    prioridad: 'alta',
    area: 'Comercial',
    titulo,
    mensaje,
    accion_sugerida: `Responder al cliente por WhatsApp (${tel}).`,
    clave,
    ref_tipo: 'whatsapp',
    ref_id: refId,
    suena: true,
    estado: 'nueva',
  })
  return !error
}

/**
 * Deja constancia del mensaje que envió el bot en `minorista_comunicaciones`
 * (bitácora existente). Best-effort: si falla, no interrumpe la atención.
 */
export async function registrarComunicacion(
  db: SupabaseClient,
  args: { telefono: string; respuesta: Respuesta; pedidoId?: string | null }
): Promise<void> {
  try {
    await db.from('minorista_comunicaciones').insert({
      minorista_pedido_id: args.pedidoId ?? null,
      tipo: args.respuesta.derivarHumano ? 'incidencia' : 'personalizado',
      canal: 'whatsapp',
      marca: MARCA_BROTES,
      destino: normalizarTelefonoCL(args.telefono) || args.telefono,
      texto: `🤖 ${args.respuesta.texto}`,
      estado: 'enviado',
    })
  } catch { /* bitácora best-effort */ }
}

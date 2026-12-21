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
import { BROTES_INFO, type PedidoResumen, type Respuesta, type InfoMarca, type TurnoConversacion } from '@/lib/whatsapp/responder'

// Clave única en app_config donde se guarda la configuración editable del bot
// (lo que Naty modifica desde el panel Gerencia › Bot WhatsApp).
export const CLAVE_INFO_WHATSAPP = 'whatsapp_brotes_info'

// Memoria de conversación por teléfono (sin tabla nueva: una fila en app_config
// por cliente, clave `waconv:<tel>`). Ventana y tope para no crecer sin control.
const PREFIJO_CONV = 'waconv:'
const CONV_MAX_TURNOS = 12          // guardamos los últimos N turnos
const CONV_FRESCURA_MS = 12 * 60 * 60 * 1000 // >12 h sin hablar → conversación nueva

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

/**
 * Dado el id de una alerta de handoff, devuelve el teléfono del cliente a quien
 * hay que responder. El teléfono se toma de `clave` ("wa:<tel>"), que se escribe
 * en el servidor al crear la alerta → NUNCA se confía en un teléfono que venga
 * del cliente. Devuelve null si la alerta no existe o no es de WhatsApp.
 */
export async function telefonoDeAlerta(
  db: SupabaseClient,
  alertaId: string
): Promise<{ telefono: string; resuelta: boolean } | null> {
  const { data } = await db
    .from('notificaciones')
    .select('clave, tipo, estado')
    .eq('id', alertaId)
    .maybeSingle()
  if (!data) return null
  const row = data as Row
  if (S(row.tipo) !== 'whatsapp_handoff') return null
  const clave = S(row.clave)
  const tel = clave.startsWith('wa:') ? clave.slice(3) : ''
  if (!tel) return null
  return { telefono: tel, resuelta: S(row.estado) === 'resuelta' }
}

/**
 * Tras enviar la respuesta humana por la API: la deja en la bitácora
 * (`minorista_comunicaciones`, marcada con 👤 para distinguirla del 🤖 del bot)
 * y CIERRA la alerta (estado 'resuelta') para que salga de "Alertas abiertas".
 */
export async function cerrarHandoff(
  db: SupabaseClient,
  args: { alertaId: string; telefono: string; texto: string }
): Promise<void> {
  try {
    await db.from('minorista_comunicaciones').insert({
      tipo: 'personalizado',
      canal: 'whatsapp',
      marca: MARCA_BROTES,
      destino: normalizarTelefonoCL(args.telefono) || args.telefono,
      texto: `👤 ${S(args.texto)}`,
      estado: 'enviado',
    })
  } catch { /* bitácora best-effort */ }
  await db.from('notificaciones').update({ estado: 'resuelta' }).eq('id', args.alertaId)
}

// ───────────────────────────────────────────────────────────────────────────
// Configuración EDITABLE del bot (datos de marca) — lectura y saneado.
//
// El cerebro (responder.ts) trae un VALOR POR DEFECTO en BROTES_INFO. En vivo,
// el bot usa lo que Naty edita desde el panel de la Central, guardado como JSON
// en app_config.clave = 'whatsapp_brotes_info'. Aquí lo leemos y lo saneamos
// (nunca confiamos ciegamente en el JSON guardado: tipamos y acotamos).
// ───────────────────────────────────────────────────────────────────────────

const str = (v: unknown, max = 1200): string => S(v).slice(0, max).trim()
const num = (v: unknown, fallback: number): number => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback
}
const bool = (v: unknown, fallback: boolean): boolean =>
  typeof v === 'boolean' ? v : fallback
const lista = (v: unknown, maxItems = 40, maxLen = 120): string[] => {
  const arr = Array.isArray(v)
    ? v
    : typeof v === 'string'
      ? v.split(/[\n,]/) // tolera "a, b, c" o una por línea
      : []
  return arr
    .map(x => S(x).slice(0, maxLen).trim())
    .filter(Boolean)
    .slice(0, maxItems)
}
// FAQ: arreglo de {p, r}. Acota cantidad y largo. Descarta items incompletos.
const faqLista = (v: unknown, maxItems = 40): { p: string; r: string }[] => {
  if (!Array.isArray(v)) return []
  return v
    .map(x => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .map(x => ({ p: S(x.p).slice(0, 300).trim(), r: S(x.r).slice(0, 1200).trim() }))
    .filter(x => x.p && x.r)
    .slice(0, maxItems)
}
// Usos/cocción: arreglo de {producto, info}.
const usosLista = (v: unknown, maxItems = 60): { producto: string; info: string }[] => {
  if (!Array.isArray(v)) return []
  return v
    .map(x => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .map(x => ({ producto: S(x.producto).slice(0, 120).trim(), info: S(x.info).slice(0, 1200).trim() }))
    .filter(x => x.producto && x.info)
    .slice(0, maxItems)
}

/**
 * Convierte un objeto cualquiera (JSON guardado o body del panel) en un
 * InfoMarca válido, combinándolo sobre el default. PURO y defensivo: campos
 * ausentes o inválidos caen al default. Útil tanto para leer como para guardar.
 */
export function sanitizarInfo(raw: unknown): InfoMarca {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = (o.despacho && typeof o.despacho === 'object' ? o.despacho : {}) as Record<string, unknown>
  const m = (o.mayorista && typeof o.mayorista === 'object' ? o.mayorista : {}) as Record<string, unknown>
  const saludo = str(o.saludo, 600)
  const cierre = str(o.cierre_humano, 600)
  return {
    marca: str(o.marca, 80) || BROTES_INFO.marca,
    asistente_nombre: str(o.asistente_nombre, 40) || BROTES_INFO.asistente_nombre,
    que_es: str(o.que_es, 400) || BROTES_INFO.que_es,
    web: str(o.web, 200) || BROTES_INFO.web,
    despacho: {
      costo_clp: num(d.costo_clp, BROTES_INFO.despacho.costo_clp),
      zona: str(d.zona, 300) || BROTES_INFO.despacho.zona,
      excepciones: 'excepciones' in d ? lista(d.excepciones) : BROTES_INFO.despacho.excepciones,
      nota: str(d.nota, 600) || BROTES_INFO.despacho.nota,
    },
    horarios: str(o.horarios, 600) || BROTES_INFO.horarios,
    como_comprar: str(o.como_comprar, 800) || BROTES_INFO.como_comprar,
    mayorista: {
      como: str(m.como, 800) || BROTES_INFO.mayorista.como,
      url_registro: str(m.url_registro, 300), // '' si no hay link (default vacío)
      avisar_persona: bool(m.avisar_persona, BROTES_INFO.mayorista.avisar_persona),
    },
    productos_destacados: 'productos_destacados' in o ? lista(o.productos_destacados) : BROTES_INFO.productos_destacados,
    medios_pago: str(o.medios_pago, 600) || BROTES_INFO.medios_pago,
    faq: 'faq' in o ? faqLista(o.faq) : BROTES_INFO.faq,
    usos: 'usos' in o ? usosLista(o.usos) : BROTES_INFO.usos,
    ...(saludo ? { saludo } : {}),
    ...(cierre ? { cierre_humano: cierre } : {}),
  }
}

/**
 * Lee la configuración editable del bot desde app_config y la devuelve saneada
 * y combinada sobre el default. Best-effort: ante cualquier fallo (sin fila,
 * JSON inválido, error de BD) devuelve el default (BROTES_INFO). Nunca lanza.
 */
export async function cargarInfoMarca(db: SupabaseClient): Promise<InfoMarca> {
  try {
    const { data, error } = await db
      .from('app_config')
      .select('valor')
      .eq('clave', CLAVE_INFO_WHATSAPP)
      .maybeSingle()
    if (error || !data?.valor) return BROTES_INFO
    const parsed = typeof data.valor === 'string' ? JSON.parse(data.valor) : data.valor
    return sanitizarInfo(parsed)
  } catch {
    return BROTES_INFO
  }
}

// ───────────────────────────────────────────────────────────────────────────
// MEMORIA DE CONVERSACIÓN por teléfono (para que el bot mantenga el hilo y no
// repita la pregunta). Sin tabla nueva: una fila en app_config por cliente,
// clave `waconv:<tel>`, con los últimos turnos + marca de tiempo. Best-effort:
// ante cualquier fallo NO interrumpe la atención (devuelve [] / no lanza).
// ───────────────────────────────────────────────────────────────────────────
const claveConv = (telefono: string) => PREFIJO_CONV + (normalizarTelefonoCL(telefono) || S(telefono))

function saneaTurnos(v: unknown): TurnoConversacion[] {
  if (!Array.isArray(v)) return []
  return v
    .map(x => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .map(x => ({ rol: S(x.rol) === 'bot' ? 'bot' as const : 'cliente' as const, texto: S(x.texto).slice(0, 1500).trim() }))
    .filter(t => t.texto)
    .slice(-CONV_MAX_TURNOS)
}

/**
 * Devuelve los últimos turnos de la conversación de este teléfono, SOLO si la
 * conversación sigue "fresca" (último mensaje hace menos de CONV_FRESCURA_MS);
 * si es vieja, se considera una conversación nueva y devuelve []. Nunca lanza.
 */
export async function cargarHistorial(db: SupabaseClient, telefono: string): Promise<TurnoConversacion[]> {
  try {
    const { data, error } = await db
      .from('app_config')
      .select('valor')
      .eq('clave', claveConv(telefono))
      .maybeSingle()
    if (error || !data?.valor) return []
    const parsed = typeof data.valor === 'string' ? JSON.parse(data.valor) : data.valor
    const o = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>
    const ts = Number(o.actualizado || 0)
    if (ts && Date.now() - ts > CONV_FRESCURA_MS) return [] // conversación vieja → arranca de cero
    return saneaTurnos(o.turnos)
  } catch {
    return []
  }
}

/**
 * Agrega el turno del cliente y el del bot a la memoria de la conversación,
 * acotando a los últimos CONV_MAX_TURNOS. Best-effort (no lanza).
 */
export async function guardarTurnos(
  db: SupabaseClient,
  telefono: string,
  args: { cliente: string; bot: string }
): Promise<void> {
  try {
    const previos = await cargarHistorial(db, telefono)
    const turnos = saneaTurnos([
      ...previos,
      { rol: 'cliente', texto: args.cliente },
      { rol: 'bot', texto: args.bot },
    ])
    const valor = JSON.stringify({ turnos, actualizado: Date.now() })
    await db.from('app_config').upsert({ clave: claveConv(telefono), valor }, { onConflict: 'clave' })
  } catch { /* la memoria es best-effort: si falla, no rompe la atención */ }
}

import type { createServerClient } from '@/lib/supabase/server'
import {
  esMayoristaVerificado, esMinoristaVerificado, claveIdentidad, origenEsDelSocio,
} from './ventas'

// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Reunión de ventas verificadas de marca Brotes desde la Central.
//  SOLO-LECTURA. Se usa con el cliente service-role (desde los endpoints del
//  portal del socio, que ya validaron el rol SocioBrotes).
//
//  Regla de "cliente nuevo" (decisión de Naty): elegible SOLO la PRIMERA compra
//  verificada de cada cliente. La 2ª en adelante es "de la casa" (no comisiona).
//  Línea base: una venta anterior a `acuerdo.fecha_inicio` marca al cliente como
//  histórico; su 1ª compra DENTRO del acuerdo ya no cuenta como nueva.
//
//  Supuestos documentados (ver artifact §L):
//   • COGS estimado con products.costo_total × cantidad (no se congela el costo
//     por venta todavía). La comisión MercadoPago y el costo real de despacho
//     NO están registrados hoy → entran como deducciones manuales en el acuerdo.
//   • Atribución al socio: por `access_requests.origen` (mayorista) o por filas
//     en crm_atribucion (override). El retail (WooCommerce) no trae origen, así
//     que su atribución en el MVP es por crm_atribucion manual.
// ════════════════════════════════════════════════════════════════════════

type DB = ReturnType<typeof createServerClient>

export interface AcuerdoVigente {
  id: string | null
  pctSocio: number
  modalidad: 'diferido' | 'directo' | 'mixto'
  fraccionAporteSocio: number
  definicionClienteNuevo: string
  ventanaDias: number | null
  fechaInicio: string          // YYYY-MM-DD
  origenesSocio: string[]
  marcaLike: string
  deducciones: Record<string, unknown>
}

export interface VentaBrotes {
  fuente: 'mayorista' | 'minorista'
  pedidoId: string
  numero: string | null
  fecha: string | null
  clave: string
  clienteNombre: string | null
  origen: string | null
  monto: number
  cogsEstimado: number
  esPrimeraCompra: boolean
  atribuidaSocio: boolean
}

export interface AgregadosBrotes {
  desde: string | null
  hasta: string | null
  ventasTodas: VentaBrotes[]          // histórico completo con flags (para clasificar clientes)
  ventasPeriodo: VentaBrotes[]        // todas las ventas verificadas Brotes del período
  conversiones: VentaBrotes[]         // elegibles: 1ª compra + atribuida al socio, en período
  clientesNuevos: number
  clientesRecurrentes: number
  ventasVerificadasMonto: number      // monto de TODAS las verificadas del período
  ventasElegiblesMonto: number        // monto solo de conversiones
  cogsEstimadoElegible: number
}

const ACUERDO_DEFAULT: AcuerdoVigente = {
  id: null,
  pctSocio: 0.30,
  modalidad: 'diferido',
  fraccionAporteSocio: 0,
  definicionClienteNuevo: 'primera_compra',
  ventanaDias: null,
  fechaInicio: '1970-01-01',
  origenesSocio: [],
  marcaLike: 'Brotes%',
  deducciones: {},
}

/** Lee el acuerdo vigente (mayor versión activa). Degrada al default si la tabla aún no existe. */
export async function leerAcuerdoVigente(db: DB): Promise<AcuerdoVigente> {
  try {
    const { data, error } = await db
      .from('crm_acuerdos')
      .select('id, pct_socio, modalidad_coinversion, fraccion_aporte_socio, definicion_cliente_nuevo, ventana_dias, fecha_inicio, origenes_socio, marca_like, deducciones')
      .eq('activo', true)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error || !data) return ACUERDO_DEFAULT
    return {
      id: data.id,
      pctSocio: Number(data.pct_socio ?? 0.30),
      modalidad: (data.modalidad_coinversion as AcuerdoVigente['modalidad']) || 'diferido',
      fraccionAporteSocio: Number(data.fraccion_aporte_socio ?? 0),
      definicionClienteNuevo: data.definicion_cliente_nuevo || 'primera_compra',
      ventanaDias: data.ventana_dias ?? null,
      fechaInicio: String(data.fecha_inicio || '1970-01-01'),
      origenesSocio: Array.isArray(data.origenes_socio) ? data.origenes_socio : [],
      marcaLike: data.marca_like || 'Brotes%',
      deducciones: (data.deducciones as Record<string, unknown>) || {},
    }
  } catch {
    return ACUERDO_DEFAULT
  }
}

function enRango(fecha: string | null, desde: string | null, hasta: string | null): boolean {
  if (!fecha) return false
  const f = fecha.slice(0, 10)
  if (desde && f < desde) return false
  if (hasta && f > hasta) return false
  return true
}

/**
 * Reúne TODAS las ventas verificadas de marca Brotes (histórico completo, para
 * poder determinar la 1ª compra), las marca, y luego recorta al período pedido.
 */
export async function reunirVentasBrotes(
  db: DB,
  opts: { desde?: string | null; hasta?: string | null; acuerdo: AcuerdoVigente },
): Promise<AgregadosBrotes> {
  const { acuerdo } = opts
  const desde = opts.desde || null
  const hasta = opts.hasta || null
  const canales = acuerdo.origenesSocio.length ? acuerdo.origenesSocio : undefined

  const ventas: VentaBrotes[] = []

  // ── Mapa de costos y marca de productos (para COGS y filtro de marca mayorista) ──
  const { data: prods } = await db.from('products').select('id, marca, costo_total')
  const costoPorProducto = new Map<string, number>()
  const marcaPorProducto = new Map<string, string>()
  for (const p of prods || []) {
    costoPorProducto.set(String(p.id), Number(p.costo_total) || 0)
    marcaPorProducto.set(String(p.id), String(p.marca || ''))
  }
  const esMarcaBrotes = (marca?: string | null) => /^brotes/i.test(String(marca || ''))

  // ── MINORISTA (tiene columna marca directa) ──────────────────────────────
  const { data: minPedidos } = await db
    .from('minorista_pedidos')
    .select('id, numero, estado, total, created_at, cliente_nombre, cliente_email, cliente_telefono, marca')
    .ilike('marca', acuerdo.marcaLike)
  for (const p of minPedidos || []) {
    if (!esMinoristaVerificado(p.estado)) continue
    ventas.push({
      fuente: 'minorista',
      pedidoId: String(p.id),
      numero: p.numero ?? null,
      fecha: p.created_at ?? null,
      clave: claveIdentidad({ email: p.cliente_email, telefono: p.cliente_telefono, nombre: p.cliente_nombre }),
      clienteNombre: p.cliente_nombre ?? null,
      origen: null, // WooCommerce no trae origen en el MVP
      monto: Number(p.total) || 0,
      cogsEstimado: 0, // los items minorista no guardan producto_id → sin COGS fiable aún
      esPrimeraCompra: false,
      atribuidaSocio: false,
    })
  }

  // ── MAYORISTA (marca vía items→products) ─────────────────────────────────
  const { data: mayPedidos } = await db
    .from('mayorista_pedidos')
    .select('id, numero_pedido, estado, mp_status, total, created_at, mayorista_id, items:mayorista_pedido_items(producto_id, cantidad)')
  // Orígenes por mayorista (desde access_requests)
  const { data: solicitudes } = await db
    .from('access_requests')
    .select('mayorista_id, origen')
    .not('mayorista_id', 'is', null)
  const origenPorMayorista = new Map<string, string>()
  for (const s of solicitudes || []) {
    if (s.mayorista_id && s.origen) origenPorMayorista.set(String(s.mayorista_id), String(s.origen))
  }
  // Fichas de mayorista para identidad
  const { data: mayoristas } = await db.from('mayoristas').select('id, nombre, email, rut, telefono')
  const fichaMayorista = new Map<string, { nombre?: string; email?: string; rut?: string; telefono?: string }>()
  for (const m of mayoristas || []) fichaMayorista.set(String(m.id), m)

  for (const p of mayPedidos || []) {
    if (!esMayoristaVerificado(p.estado, p.mp_status)) continue
    const items = (p.items as { producto_id: string | null; cantidad: number }[]) || []
    const esBrotes = items.some(it => it.producto_id && esMarcaBrotes(marcaPorProducto.get(String(it.producto_id))))
    if (!esBrotes) continue
    const cogs = items.reduce((acc, it) => {
      const c = it.producto_id ? (costoPorProducto.get(String(it.producto_id)) || 0) : 0
      return acc + c * (Number(it.cantidad) || 0)
    }, 0)
    const ficha = p.mayorista_id ? fichaMayorista.get(String(p.mayorista_id)) : undefined
    ventas.push({
      fuente: 'mayorista',
      pedidoId: String(p.id),
      numero: p.numero_pedido ?? null,
      fecha: p.created_at ?? null,
      clave: claveIdentidad({ email: ficha?.email, rut: ficha?.rut, telefono: ficha?.telefono, nombre: ficha?.nombre })
        || (p.mayorista_id ? `may:${p.mayorista_id}` : ''),
      clienteNombre: ficha?.nombre ?? null,
      origen: p.mayorista_id ? (origenPorMayorista.get(String(p.mayorista_id)) ?? null) : null,
      monto: Number(p.total) || 0,
      cogsEstimado: cogs,
      esPrimeraCompra: false,
      atribuidaSocio: false,
    })
  }

  // ── Atribución desde crm_atribucion: override económico + ORIGEN minorista ──
  // (Pieza 1 "lado receptor": el webhook minorista guarda aquí el origen UTM; el
  //  mayorista ya trae origen vía access_requests.origen.)
  const atribManual = new Set<string>()             // pedidoId con atribución socio forzada
  const origenMinorista = new Map<string, string>() // minorista_pedido_id → origen (más reciente)
  try {
    const { data: atrib } = await db
      .from('crm_atribucion')
      .select('mayorista_pedido_id, minorista_pedido_id, atribuido_al_socio, origen, evento_ts')
      .order('evento_ts', { ascending: false })
    for (const a of atrib || []) {
      if (a.atribuido_al_socio) {
        if (a.mayorista_pedido_id) atribManual.add(String(a.mayorista_pedido_id))
        if (a.minorista_pedido_id) atribManual.add(String(a.minorista_pedido_id))
      }
      if (a.minorista_pedido_id && a.origen && !origenMinorista.has(String(a.minorista_pedido_id))) {
        origenMinorista.set(String(a.minorista_pedido_id), String(a.origen))
      }
    }
  } catch { /* tabla aún no existe */ }

  // ── Determinar 1ª compra por identidad + atribución ───────────────────────
  ventas.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')))
  const primeraVista = new Set<string>()
  for (const v of ventas) {
    const clave = v.clave || `${v.fuente}:${v.pedidoId}` // sin identidad → se trata como único
    if (!primeraVista.has(clave)) {
      primeraVista.add(clave)
      // 1ª compra verificada del cliente. Elegible solo si NO es histórico
      // (su 1ª compra cae en/ después de la línea base del acuerdo).
      v.esPrimeraCompra = String(v.fecha || '').slice(0, 10) >= acuerdo.fechaInicio
    }
    const porOrigen = origenEsDelSocio(v.origen, canales)
    const porManual = atribManual.has(v.pedidoId)
    v.atribuidaSocio = porOrigen || porManual
  }

  // ── Recortar al período y armar agregados ─────────────────────────────────
  const ventasPeriodo = ventas.filter(v => enRango(v.fecha, desde, hasta))
  const conversiones = ventasPeriodo.filter(v => v.esPrimeraCompra && v.atribuidaSocio)

  const clientesNuevos = new Set(conversiones.map(v => v.clave)).size
  const clavesPeriodo = new Set(ventasPeriodo.map(v => v.clave))
  const clavesNuevas = new Set(conversiones.map(v => v.clave))
  const clientesRecurrentes = [...clavesPeriodo].filter(c => !clavesNuevas.has(c)).length

  const ventasVerificadasMonto = ventasPeriodo.reduce((a, v) => a + v.monto, 0)
  const ventasElegiblesMonto = conversiones.reduce((a, v) => a + v.monto, 0)
  const cogsEstimadoElegible = conversiones.reduce((a, v) => a + v.cogsEstimado, 0)

  return {
    desde, hasta,
    ventasTodas: ventas,
    ventasPeriodo, conversiones,
    clientesNuevos, clientesRecurrentes,
    ventasVerificadasMonto, ventasElegiblesMonto, cogsEstimadoElegible,
  }
}

/** Suma de inversión compartida aprobada del período (crm_gastos). Degrada a 0. */
export async function sumarInversion(
  db: DB, opts: { desde?: string | null; hasta?: string | null },
): Promise<{ total: number; aporteSocio: number }> {
  try {
    let q = db.from('crm_gastos').select('monto, aporte_socio, financiado_por, fecha').eq('aprobado', true)
    if (opts.desde) q = q.gte('fecha', opts.desde)
    if (opts.hasta) q = q.lte('fecha', opts.hasta)
    const { data, error } = await q
    if (error || !data) return { total: 0, aporteSocio: 0 }
    const total = data.reduce((a, g) => a + (Number(g.monto) || 0), 0)
    const aporteSocio = data.reduce((a, g) => a + (Number(g.aporte_socio) || 0), 0)
    return { total, aporteSocio }
  } catch {
    return { total: 0, aporteSocio: 0 }
  }
}

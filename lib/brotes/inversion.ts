import type { createServerClient } from '@/lib/supabase/server'
import type { AcuerdoVigente } from './datos'

// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Cuenta corriente de inversiones del socio (Bloque D).
//  SOLO-LECTURA para el socio. Lee crm_gastos + crm_cuenta_socio + crm_campanas.
//  Funciona aunque la liquidación de utilidades sea provisional.
//  NO aplica compensaciones definitivas ni cobros de pérdidas (eso requiere
//  aprobación; aquí solo se muestran saldos y movimientos auditables).
// ════════════════════════════════════════════════════════════════════════

type DB = ReturnType<typeof createServerClient>

// Categorías de inversión fijas (pedidas por gerencia).
export const CATEGORIAS_INVERSION = [
  'Meta Ads', 'Google Ads', 'YouTube Ads', 'Fotografía', 'Grabación y edición',
  'Diseños', 'Producción de contenido', 'Colaboraciones autorizadas', 'Otros gastos aprobados',
] as const

export interface MovimientoCuenta {
  fecha: string | null
  tipo: string            // aporte | recuperacion | liquidacion | ajuste
  descripcion: string | null
  monto: number           // + a favor del socio, − en contra
}

export interface GastoInversion {
  fecha: string | null
  categoria: string
  descripcion: string | null
  monto: number
  financiadoPor: string   // empresa | socio | mixto
  aporteSocio: number
  aprobado: boolean
  comprobanteUrl: string | null
}

export interface ResumenInversion {
  presupuestoAprobado: number      // Σ crm_campanas.presupuesto del período
  gastoEjecutado: number           // Σ crm_gastos.aprobado del período
  porCategoria: { categoria: string; monto: number }[]
  // Responsabilidad 70/30 sobre el gasto ejecutado
  responsabilidadEmpresa: number   // 70%
  responsabilidadSocio: number     // 30%
  aporteSocioRealizado: number     // efectivo que puso el socio (gastos + cuenta)
  aporteSocioPendiente: number     // responsabilidadSocio − aporteRealizado (nunca < 0 aquí)
  gastos: GastoInversion[]
  movimientos: MovimientoCuenta[]
  hayDatos: boolean
}

function enRango(fecha: string | null, desde?: string | null, hasta?: string | null): boolean {
  if (!fecha) return true
  const f = fecha.slice(0, 10)
  if (desde && f < desde) return false
  if (hasta && f > hasta) return false
  return true
}

export async function reunirInversion(
  db: DB,
  opts: { desde?: string | null; hasta?: string | null; acuerdo: AcuerdoVigente },
): Promise<ResumenInversion> {
  const { desde, hasta, acuerdo } = opts
  const pctSocio = acuerdo.pctSocio

  // Gastos ejecutados (aprobados)
  let gastos: GastoInversion[] = []
  try {
    let q = db.from('crm_gastos').select('fecha, categoria, descripcion, monto, financiado_por, aporte_socio, aprobado, comprobante_url').eq('aprobado', true)
    if (desde) q = q.gte('fecha', desde)
    if (hasta) q = q.lte('fecha', hasta)
    const { data } = await q
    gastos = (data || []).map(g => ({
      fecha: g.fecha ?? null,
      categoria: g.categoria || 'Otros gastos aprobados',
      descripcion: g.descripcion ?? null,
      monto: Number(g.monto) || 0,
      financiadoPor: g.financiado_por || 'empresa',
      aporteSocio: Number(g.aporte_socio) || 0,
      aprobado: !!g.aprobado,
      comprobanteUrl: g.comprobante_url ?? null,
    }))
  } catch { /* tabla no existe */ }

  // Presupuesto aprobado (campañas)
  let presupuestoAprobado = 0
  try {
    const { data } = await db.from('crm_campanas').select('presupuesto, fecha_inicio')
    for (const c of data || []) {
      if (enRango(c.fecha_inicio ?? null, desde, hasta)) presupuestoAprobado += Number(c.presupuesto) || 0
    }
  } catch { /* tabla no existe */ }

  // Movimientos de la cuenta corriente (ledger)
  let movimientos: MovimientoCuenta[] = []
  try {
    let q = db.from('crm_cuenta_socio').select('fecha, tipo, descripcion, monto').order('fecha', { ascending: false })
    if (desde) q = q.gte('fecha', desde)
    if (hasta) q = q.lte('fecha', hasta)
    const { data } = await q
    movimientos = (data || []).map(m => ({
      fecha: m.fecha ?? null, tipo: m.tipo || 'ajuste', descripcion: m.descripcion ?? null, monto: Number(m.monto) || 0,
    }))
  } catch { /* tabla no existe */ }

  const gastoEjecutado = gastos.reduce((a, g) => a + g.monto, 0)

  // Por categoría (categorías fijas, en orden; otras caen en "Otros")
  const mapa = new Map<string, number>()
  for (const cat of CATEGORIAS_INVERSION) mapa.set(cat, 0)
  for (const g of gastos) {
    const cat = (CATEGORIAS_INVERSION as readonly string[]).includes(g.categoria) ? g.categoria : 'Otros gastos aprobados'
    mapa.set(cat, (mapa.get(cat) || 0) + g.monto)
  }
  const porCategoria = [...mapa.entries()].map(([categoria, monto]) => ({ categoria, monto }))

  const responsabilidadSocio = Math.round(gastoEjecutado * pctSocio)
  const responsabilidadEmpresa = Math.round(gastoEjecutado * (1 - pctSocio))

  // Aporte realizado del socio: efectivo que puso (gastos financiados por él + aportes en la cuenta)
  const aporteDeGastos = gastos.reduce((a, g) => a + (g.financiadoPor === 'socio' ? g.monto : g.aporteSocio), 0)
  const aporteDeCuenta = movimientos.filter(m => m.tipo === 'aporte').reduce((a, m) => a + m.monto, 0)
  const aporteSocioRealizado = aporteDeGastos + aporteDeCuenta
  const aporteSocioPendiente = Math.max(0, responsabilidadSocio - aporteSocioRealizado)

  const hayDatos = gastos.length > 0 || movimientos.length > 0 || presupuestoAprobado > 0

  return {
    presupuestoAprobado, gastoEjecutado, porCategoria,
    responsabilidadEmpresa, responsabilidadSocio,
    aporteSocioRealizado, aporteSocioPendiente,
    gastos, movimientos, hayDatos,
  }
}

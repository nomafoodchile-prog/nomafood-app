import type { createServerClient } from '@/lib/supabase/server'
import { leerAcuerdoVigente, reunirVentasBrotes, sumarInversion } from './datos'
import { calcularReparto } from './reparto'
import { resolverDeducciones, type LineaDeduccion } from './deducciones'

// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Panel INTERNO de gerencia (Área Brotes/Socio DENTRO de la
//  Central). SOLO-LECTURA. Se usa con el cliente service-role desde el endpoint
//  /api/central/brotes/panel, que YA validó rol Central (getCentralUser).
//
//  Es el ESPEJO del portal del socio, pero del lado de la empresa: además de
//  los KPIs y el reparto 70/30, prepara las vistas de atribución (de dónde vino
//  cada cliente, por persona y por canal) y el ranking de vendedores.
//
//  Diferencias con el portal del socio:
//   • Aquí los nombres de cliente van COMPLETOS (es la dueña quien mira).
//   • Expone el detalle de deducciones con estados para que gerencia confirme.
//
//  Atribución: HOY el origen viene de access_requests.origen (mayorista) y de
//  crm_atribucion (override). El motor de atribución híbrida (UTM/vendedor/link
//  personal) es la Pieza 1 y aún no está cableado → lo no reconocido cae en
//  "Orgánico / Directo" y `atribucionHabilitada` avisa cuánto falta por activar.
// ════════════════════════════════════════════════════════════════════════

type DB = ReturnType<typeof createServerClient>

export interface Rebanada { etiqueta: string; monto: number; pct: number }
export interface FilaVendedor { nombre: string; monto: number; nuevos: number }
export interface FilaClientePanel {
  cliente: string          // nombre COMPLETO (vista interna)
  persona: string          // a quién se atribuye (Alfonso/Vicente/Naty/Orgánico)
  canal: string            // plataforma (Facebook/Instagram/Google/TikTok/Terreno/Orgánico)
  segmento: 'nuevo' | 'historico' | 'recurrente'
  monto: number
  elegibleSocio: boolean
}

export interface PanelCentral {
  periodo: { desde: string | null; hasta: string | null }
  kpis: {
    ventasVerificadas: { monto: number; cantidad: number }
    clientesNuevos: number
    clientesRecurrentes: number
    inversion: number
    liquidacion: {
      distribuible: number
      gananciaNetaSocio: number
      transferencia: number
      empresa: number
      provisional: boolean
      enPerdida: boolean
    }
  }
  acuerdo: {
    pctSocio: number
    modalidad: string
    vigenteDesde: string
    hayAcuerdoCargado: boolean
  }
  porPersona: Rebanada[]
  porCanal: Rebanada[]
  vendedores: FilaVendedor[]
  clientes: FilaClientePanel[]
  deducciones: { lineas: LineaDeduccion[]; provisional: boolean; completa: boolean }
  atribucion: {
    habilitada: boolean          // true si hay al menos una venta con origen reconocido
    montoAtribuido: number
    montoOrganico: number
  }
}

const ORGANICO = 'Orgánico / Directo'

/** Deriva la plataforma/canal a partir del texto de origen (UTM o manual). */
function canalDeOrigen(origen: string | null): string {
  const o = String(origen || '').toLowerCase()
  if (!o) return ORGANICO
  if (/(facebook|fb|meta)/.test(o)) return 'Facebook'
  if (/(instagram|\big\b|ig_)/.test(o)) return 'Instagram'
  if (/(google|adwords|gads|gclid)/.test(o)) return 'Google'
  if (/tiktok/.test(o)) return 'TikTok'
  if (/(terreno|presencial|vendedor|feria)/.test(o)) return 'Terreno'
  return 'Otro'
}

/** Deriva la persona/socio responsable del origen. Heurística hasta la Pieza 1. */
function personaDeOrigen(origen: string | null): string {
  const o = String(origen || '').toLowerCase()
  if (!o) return 'Orgánico'
  if (/alfonso/.test(o)) return 'Alfonso'
  if (/(vicente|terreno|presencial|feria)/.test(o)) return 'Vicente'
  if (/(naty|nataly|instagram)/.test(o)) return 'Naty'
  if (/(facebook|fb|meta|google|adwords|gads|ads|campa)/.test(o)) return 'Alfonso' // pauta pagada ≈ socio digital
  return 'Orgánico'
}

function rebanadas(mapa: Map<string, number>, total: number): Rebanada[] {
  return [...mapa.entries()]
    .map(([etiqueta, monto]) => ({ etiqueta, monto, pct: total > 0 ? Math.round((monto / total) * 100) : 0 }))
    .sort((a, b) => b.monto - a.monto)
}

export async function reunirPanelCentral(
  db: DB, opts: { desde?: string | null; hasta?: string | null },
): Promise<PanelCentral> {
  const acuerdo = await leerAcuerdoVigente(db)
  const agg = await reunirVentasBrotes(db, { desde: opts.desde, hasta: opts.hasta, acuerdo })
  const inv = await sumarInversion(db, { desde: opts.desde, hasta: opts.hasta })
  const ded = await resolverDeducciones(db, { desde: opts.desde, hasta: opts.hasta, ventasElegibles: agg.ventasElegiblesMonto })
  const reparto = calcularReparto({
    ventasElegibles: agg.ventasElegiblesMonto,
    costosOperativos: ded.totalConocido,
    inversionCompartida: inv.total,
    pctSocio: acuerdo.pctSocio,
    modalidad: acuerdo.modalidad,
    fraccionAporteSocio: acuerdo.fraccionAporteSocio,
  })

  // ── Atribución por persona y por canal (sobre las ventas del período) ──────
  const totalPeriodo = agg.ventasVerificadasMonto
  const porPersonaMap = new Map<string, number>()
  const porCanalMap = new Map<string, number>()
  let montoAtribuido = 0
  for (const v of agg.ventasPeriodo) {
    const persona = personaDeOrigen(v.origen)
    const canal = canalDeOrigen(v.origen)
    porPersonaMap.set(persona, (porPersonaMap.get(persona) || 0) + v.monto)
    porCanalMap.set(canal, (porCanalMap.get(canal) || 0) + v.monto)
    if (persona !== 'Orgánico') montoAtribuido += v.monto
  }

  // ── Ranking de vendedores (por persona atribuida, con clientes nuevos) ─────
  const vendMap = new Map<string, { monto: number; nuevosClaves: Set<string> }>()
  for (const v of agg.ventasPeriodo) {
    const persona = personaDeOrigen(v.origen)
    if (persona === 'Orgánico') continue
    const cur = vendMap.get(persona) || { monto: 0, nuevosClaves: new Set<string>() }
    cur.monto += v.monto
    if (v.esPrimeraCompra && v.atribuidaSocio) cur.nuevosClaves.add(v.clave || v.pedidoId)
    vendMap.set(persona, cur)
  }
  const vendedores: FilaVendedor[] = [...vendMap.entries()]
    .map(([nombre, d]) => ({ nombre, monto: d.monto, nuevos: d.nuevosClaves.size }))
    .sort((a, b) => b.monto - a.monto)

  // ── Clientes del período (nombres COMPLETOS, vista interna) ────────────────
  const porCliente = new Map<string, {
    nombre: string | null; origen: string | null; compras: number; monto: number;
    primera: string | null; atribuida: boolean; activoPeriodo: boolean;
  }>()
  const clavesPeriodo = new Set(agg.ventasPeriodo.map(v => v.clave || v.pedidoId))
  for (const v of agg.ventasTodas) {
    const k = v.clave || `${v.fuente}:${v.pedidoId}`
    const cur = porCliente.get(k) || { nombre: null, origen: null, compras: 0, monto: 0, primera: null, atribuida: false, activoPeriodo: false }
    cur.nombre = cur.nombre || v.clienteNombre
    cur.origen = cur.origen || v.origen
    cur.compras += 1
    if (clavesPeriodo.has(v.clave || v.pedidoId)) { cur.monto += v.monto; cur.activoPeriodo = true }
    if (!cur.primera || String(v.fecha || '') < cur.primera) cur.primera = v.fecha
    if (v.atribuidaSocio) cur.atribuida = true
    porCliente.set(k, cur)
  }
  const clientes: FilaClientePanel[] = []
  for (const [, c] of porCliente) {
    if (!c.activoPeriodo) continue
    const primeraEnAcuerdo = (c.primera ? c.primera.slice(0, 10) : '') >= acuerdo.fechaInicio
    const segmento: FilaClientePanel['segmento'] = !primeraEnAcuerdo ? 'historico' : (c.compras > 1 ? 'recurrente' : 'nuevo')
    clientes.push({
      cliente: String(c.nombre || 'Cliente').trim(),
      persona: personaDeOrigen(c.origen),
      canal: canalDeOrigen(c.origen),
      segmento,
      monto: c.monto,
      elegibleSocio: segmento === 'nuevo' && c.atribuida,
    })
  }
  clientes.sort((a, b) => b.monto - a.monto)

  const montoOrganico = Math.max(0, totalPeriodo - montoAtribuido)

  return {
    periodo: { desde: opts.desde || null, hasta: opts.hasta || null },
    kpis: {
      ventasVerificadas: { monto: agg.ventasVerificadasMonto, cantidad: agg.ventasPeriodo.length },
      clientesNuevos: agg.clientesNuevos,
      clientesRecurrentes: agg.clientesRecurrentes,
      inversion: inv.total,
      liquidacion: {
        distribuible: reparto.resultadoDistribuible,
        gananciaNetaSocio: reparto.gananciaNetaSocio,
        transferencia: reparto.transferenciaSocio,
        empresa: reparto.gananciaNetaEmpresa,
        provisional: ded.provisional,
        enPerdida: reparto.enPerdida,
      },
    },
    acuerdo: {
      pctSocio: acuerdo.pctSocio,
      modalidad: acuerdo.modalidad,
      vigenteDesde: acuerdo.fechaInicio,
      hayAcuerdoCargado: acuerdo.id !== null,
    },
    porPersona: rebanadas(porPersonaMap, totalPeriodo),
    porCanal: rebanadas(porCanalMap, totalPeriodo),
    vendedores,
    clientes,
    deducciones: { lineas: ded.lineas, provisional: ded.provisional, completa: ded.completa },
    atribucion: {
      habilitada: montoAtribuido > 0,
      montoAtribuido,
      montoOrganico,
    },
  }
}

import type { createServerClient } from '@/lib/supabase/server'
import { leerAcuerdoVigente, reunirVentasBrotes, type AcuerdoVigente } from './datos'
import { origenEsDelSocio } from './ventas'

// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Fichas de clientes unificadas (Bloque C). SOLO-LECTURA.
//  Deriva las fichas de las ventas verificadas Brotes (agrupadas por identidad
//  deduplicada email/tel/RUT). Clasifica nuevo/histórico/recurrente y arma un
//  embudo simple. Campos RESTRINGIDOS: nombre enmascarado, sin email/tel/RUT.
// ════════════════════════════════════════════════════════════════════════

type DB = ReturnType<typeof createServerClient>

export type Segmento = 'nuevo' | 'historico' | 'recurrente'

export interface FichaCliente {
  cliente: string            // nombre enmascarado
  tipo: string               // mayorista | minorista | mixto
  origen: string
  campana: string | null
  segmento: Segmento
  primeraCompra: string | null
  compras: number
  montoTotal: number
  elegibleSocio: boolean
  revisionManual: boolean
}

export interface ResumenClientes {
  clientes: FichaCliente[]
  embudo: { oportunidad: number; interesado: number; registrado: number; pedido: number; conversion: number }
  totales: { nuevos: number; historicos: number; recurrentes: number }
}

function enmascarar(nombre: string | null): string {
  const n = String(nombre || '').trim()
  if (!n) return 'Cliente'
  const p = n.split(/\s+/)
  return `${p[0]}${p.length > 1 ? ' ' + p[p.length - 1][0] + '.' : ''}`.trim()
}

export async function reunirClientes(
  db: DB, opts: { desde?: string | null; hasta?: string | null; acuerdo?: AcuerdoVigente },
): Promise<ResumenClientes> {
  const acuerdo = opts.acuerdo || await leerAcuerdoVigente(db)
  const canales = acuerdo.origenesSocio.length ? acuerdo.origenesSocio : undefined
  const agg = await reunirVentasBrotes(db, { desde: opts.desde, hasta: opts.hasta, acuerdo })

  // Agrupar TODAS las ventas por identidad (histórico completo para clasificar)
  const porCliente = new Map<string, {
    nombre: string | null; tipos: Set<string>; origen: string | null; compras: number;
    monto: number; primera: string | null; primeraEsDelAcuerdo: boolean; atribuida: boolean;
  }>()
  for (const v of agg.ventasTodas) {
    const k = v.clave || `${v.fuente}:${v.pedidoId}`
    const cur = porCliente.get(k) || { nombre: null, tipos: new Set<string>(), origen: null, compras: 0, monto: 0, primera: null, primeraEsDelAcuerdo: false, atribuida: false }
    cur.nombre = cur.nombre || v.clienteNombre
    cur.tipos.add(v.fuente)
    cur.origen = cur.origen || v.origen
    cur.compras += 1
    cur.monto += v.monto
    if (!cur.primera || String(v.fecha || '') < cur.primera) cur.primera = v.fecha
    if (v.esPrimeraCompra) cur.primeraEsDelAcuerdo = true
    if (v.atribuidaSocio) cur.atribuida = true
    porCliente.set(k, cur)
  }

  const clientes: FichaCliente[] = []
  let nuevos = 0, historicos = 0, recurrentes = 0
  for (const [, c] of porCliente) {
    const primeraEnAcuerdo = (c.primera ? c.primera.slice(0, 10) : '') >= acuerdo.fechaInicio
    let segmento: Segmento
    if (!primeraEnAcuerdo) segmento = 'historico'
    else if (c.compras > 1) segmento = 'recurrente'
    else segmento = 'nuevo'
    if (segmento === 'nuevo') nuevos++; else if (segmento === 'historico') historicos++; else recurrentes++

    const tipo = c.tipos.size > 1 ? 'mixto' : [...c.tipos][0] || 'minorista'
    // Elegible = 1ª compra del acuerdo + atribuida al socio (regla "cliente nuevo")
    const elegible = segmento === 'nuevo' && c.atribuida
    const origenTxt = c.origen || 'sin dato'
    const revisionManual = !c.origen && c.compras > 0 // sin origen demostrable → revisar

    clientes.push({
      cliente: enmascarar(c.nombre),
      tipo,
      origen: origenTxt,
      campana: c.origen && origenEsDelSocio(c.origen, canales) ? c.origen : null,
      segmento,
      primeraCompra: c.primera ? c.primera.slice(0, 10) : null,
      compras: c.compras,
      montoTotal: c.monto,
      elegibleSocio: elegible,
      revisionManual,
    })
  }

  clientes.sort((a, b) => b.montoTotal - a.montoTotal)

  // Embudo simple (MVP: derivado de lo que hay). registrado/pedido/conversion reales;
  // oportunidad/interesado quedan en 0 hasta conectar atribución/inbox (pendiente).
  const conPedido = clientes.length
  const conversiones = clientes.filter(c => c.elegibleSocio).length
  const embudo = { oportunidad: 0, interesado: 0, registrado: conPedido, pedido: conPedido, conversion: conversiones }

  return { clientes, embudo, totales: { nuevos, historicos, recurrentes } }
}

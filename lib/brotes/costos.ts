import type { AgregadosBrotes, AcuerdoVigente } from './datos'

// ════════════════════════════════════════════════════════════════════════
//  Costos operativos del período (metodología de deducciones del acuerdo).
//
//  "Costos operativos" ≠ "inversión compartida". Aquí van los costos de las
//  ventas elegibles (COGS + despacho + comisión pasarela + IVA según acuerdo).
//  La inversión en pauta/contenido se resta DESPUÉS (en el motor 70/30).
//
//  HOY no están registrados la comisión MercadoPago ni el costo real de
//  despacho (artifact §L). Por eso se cargan A MANO en `acuerdo.deducciones`:
//    • comision_mp_pct   (fracción, ej. 0.0349) → se aplica a ventas elegibles
//    • despacho_total     (CLP absolutos del período)
//    • costos_manuales    (CLP absolutos, cualquier otro costo cargado a mano)
//    • usar_cogs_estimado (bool, default true) → incluye el COGS estimado
//  Todo transparente y auditable: se devuelve el desglose.
// ════════════════════════════════════════════════════════════════════════

export interface DesgloseCostos {
  total: number
  cogsEstimado: number
  comisionPasarela: number
  despacho: number
  manuales: number
}

function num(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export function costosOperativosDelPeriodo(agg: AgregadosBrotes, acuerdo: AcuerdoVigente): DesgloseCostos {
  const d = acuerdo.deducciones || {}
  const usarCogs = d.usar_cogs_estimado !== false // default true
  const cogsEstimado = usarCogs ? Math.round(agg.cogsEstimadoElegible) : 0
  const comisionPasarela = Math.round(agg.ventasElegiblesMonto * num(d.comision_mp_pct))
  const despacho = Math.round(num(d.despacho_total))
  const manuales = Math.round(num(d.costos_manuales))
  return {
    cogsEstimado,
    comisionPasarela,
    despacho,
    manuales,
    total: cogsEstimado + comisionPasarela + despacho + manuales,
  }
}

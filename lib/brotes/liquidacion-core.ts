import type { createServerClient } from '@/lib/supabase/server'
import {
  leerAcuerdoVigente, reunirVentasBrotes, sumarInversion,
  type AcuerdoVigente, type AgregadosBrotes,
} from './datos'
import { resolverDeducciones, type ResolucionDeducciones } from './deducciones'
import { calcularReparto, type ResultadoReparto } from './reparto'

// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — NÚCLEO ÚNICO de la liquidación 70/30.
//
//  Antes, el reparto se calculaba en TRES lugares con llamadas idénticas:
//   • el portal del socio (/api/portal/brotes/liquidacion)
//   • el panel de la Central (lib/brotes/panel-central)
//   • el candado de aprobación (/api/central/brotes/liquidacion)
//  Eran iguales por COPIA, no por diseño → riesgo de que un día diverjan y el
//  socio vea un número y la dueña otro. Este módulo es la ÚNICA fuente: los tres
//  consumen de aquí, así que es IMPOSIBLE que muestren cifras distintas.
//
//  `componerLiquidacion` es PURA (sin I/O) → 100% testeable.
//  `calcularLiquidacionPeriodo` reúne desde la BD y compone.
// ════════════════════════════════════════════════════════════════════════

type DB = ReturnType<typeof createServerClient>

type Inversion = { total: number; aporteSocio: number }

export interface LiquidacionPeriodo {
  acuerdo: AcuerdoVigente
  agg: AgregadosBrotes
  inv: Inversion
  ded: ResolucionDeducciones
  reparto: ResultadoReparto
  estado: 'provisional' | 'completa'
  provisional: boolean
}

/**
 * Compone el reparto y el estado a partir de las piezas ya reunidas. PURA.
 * Esta es la definición ÚNICA de "cómo se arma el 70/30 del período":
 *   base elegible = ventas de clientes nuevos atribuidas al socio
 *   costos        = SOLO lo conocido (estimado/confirmado); lo desconocido no suma
 *   estado        = provisional si falta alguna deducción obligatoria por confirmar
 */
export function componerLiquidacion(p: {
  acuerdo: AcuerdoVigente
  agg: AgregadosBrotes
  inv: Inversion
  ded: ResolucionDeducciones
}): { reparto: ResultadoReparto; estado: 'provisional' | 'completa'; provisional: boolean } {
  const reparto = calcularReparto({
    ventasElegibles: p.agg.ventasElegiblesMonto,
    costosOperativos: p.ded.totalConocido,
    inversionCompartida: p.inv.total,
    pctSocio: p.acuerdo.pctSocio,
    modalidad: p.acuerdo.modalidad,
    fraccionAporteSocio: p.acuerdo.fraccionAporteSocio,
  })
  return { reparto, estado: p.ded.provisional ? 'provisional' : 'completa', provisional: p.ded.provisional }
}

/**
 * Reúne las ventas/inversión/deducciones del período desde la BD y compone la
 * liquidación. Es el punto de entrada que comparten el portal del socio, el
 * panel de la Central y el candado de aprobación.
 */
export async function calcularLiquidacionPeriodo(
  db: DB, opts: { desde?: string | null; hasta?: string | null },
): Promise<LiquidacionPeriodo> {
  const acuerdo = await leerAcuerdoVigente(db)
  const agg = await reunirVentasBrotes(db, { desde: opts.desde, hasta: opts.hasta, acuerdo })
  const inv = await sumarInversion(db, { desde: opts.desde, hasta: opts.hasta })
  const ded = await resolverDeducciones(db, { desde: opts.desde, hasta: opts.hasta, ventasElegibles: agg.ventasElegiblesMonto })
  const { reparto, estado, provisional } = componerLiquidacion({ acuerdo, agg, inv, ded })
  return { acuerdo, agg, inv, ded, reparto, estado, provisional }
}

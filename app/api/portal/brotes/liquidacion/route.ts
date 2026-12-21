import { NextRequest, NextResponse } from 'next/server'
import { getSocioBrotes } from '@/lib/brotes/guard'
import { calcularLiquidacionPeriodo } from '@/lib/brotes/liquidacion-core'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/portal/brotes/liquidacion?desde&hasta
// El motor 70/30 materializado para el período: cascada, reparto y transferencia
// estimada al socio. SOLO-LECTURA (el socio observa; no aprueba ni transfiere).
//
// Las deducciones tienen ESTADO (pendiente/no_aplicable/estimado/confirmado). Si
// falta alguna OBLIGATORIA por confirmar, la liquidación es PROVISIONAL: se puede
// ver, pero NO se puede aprobar ni pagar. NUNCA se asume 0 para una obligatoria
// desconocida.
export async function GET(req: NextRequest) {
  const { esSocio, db } = await getSocioBrotes()
  if (!esSocio) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')

  // Núcleo ÚNICO compartido con el panel de la Central y el candado de
  // aprobación: garantiza que el socio y la dueña vean EXACTAMENTE lo mismo.
  const { acuerdo, agg, inv, ded, reparto, estado } = await calcularLiquidacionPeriodo(db, { desde, hasta })

  return NextResponse.json({
    ok: true,
    periodo: { desde, hasta },
    estado,                      // 'provisional' | 'completa'
    puedeAprobar: !ded.provisional,  // informativo: el socio nunca aprueba
    acuerdo: {
      pctSocio: acuerdo.pctSocio,
      modalidad: acuerdo.modalidad,
      fraccionAporteSocio: acuerdo.fraccionAporteSocio,
      hayAcuerdoCargado: acuerdo.id !== null,
    },
    cascada: {
      ventasElegibles: reparto.ventasElegibles,
      costosOperativos: reparto.costosOperativos,
      margenAntesMarketing: reparto.margenAntesMarketing,
      inversionCompartida: reparto.inversionCompartida,
      resultadoDistribuible: reparto.resultadoDistribuible,
    },
    reparto: {
      pctSocio: reparto.pctSocio,
      pctEmpresa: reparto.pctEmpresa,
      gananciaNetaSocio: reparto.gananciaNetaSocio,
      gananciaNetaEmpresa: reparto.gananciaNetaEmpresa,
    },
    liquidacionSocio: {
      modalidad: reparto.modalidad,
      parteInversionSocio: reparto.parteInversionSocio,
      anticipoSocio: reparto.anticipoSocio,
      recuperacionSocio: reparto.recuperacionSocio,
      transferenciaSocio: reparto.transferenciaSocio,
    },
    deducciones: {
      lineas: ded.lineas,          // por tipo: estado + monto + si bloquea
      totalConocido: ded.totalConocido,
      obligatoriasPendientes: ded.obligatoriasPendientes,
    },
    enPerdida: reparto.enPerdida,
    advertencias: [
      ded.provisional
        ? `Liquidación PROVISIONAL: faltan deducciones obligatorias por confirmar (${ded.obligatoriasPendientes.join(', ')}). No se puede aprobar ni pagar.`
        : null,
      !inv.total && !agg.ventasElegiblesMonto ? 'Aún no hay datos del período.' : null,
    ].filter(Boolean),
  })
}

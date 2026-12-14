import { NextRequest, NextResponse } from 'next/server'
import { getSocioBrotes } from '@/lib/brotes/guard'
import { leerAcuerdoVigente, reunirVentasBrotes, sumarInversion } from '@/lib/brotes/datos'
import { costosOperativosDelPeriodo } from '@/lib/brotes/costos'
import { calcularReparto } from '@/lib/brotes/reparto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/portal/brotes/liquidacion?desde&hasta
// El motor 70/30 materializado para el período: cascada completa, reparto y
// transferencia estimada al socio, con el desglose de deducciones. SOLO-LECTURA
// (el socio observa; no aprueba ni transfiere). Las deducciones salen del
// acuerdo (cargadas a mano hasta registrar comisión MP / despacho real).
export async function GET(req: NextRequest) {
  const { esSocio, db } = await getSocioBrotes()
  if (!esSocio) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')

  const acuerdo = await leerAcuerdoVigente(db)
  const agg = await reunirVentasBrotes(db, { desde, hasta, acuerdo })
  const inv = await sumarInversion(db, { desde, hasta })
  const costos = costosOperativosDelPeriodo(agg, acuerdo)

  const reparto = calcularReparto({
    ventasElegibles: agg.ventasElegiblesMonto,
    costosOperativos: costos.total,
    inversionCompartida: inv.total,
    pctSocio: acuerdo.pctSocio,
    modalidad: acuerdo.modalidad,
    fraccionAporteSocio: acuerdo.fraccionAporteSocio,
  })

  return NextResponse.json({
    ok: true,
    periodo: { desde, hasta },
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
    deducciones: costos,
    enPerdida: reparto.enPerdida,
    advertencias: [
      !inv.total && !agg.ventasElegiblesMonto ? 'Aún no hay datos del período: se muestran ceros.' : null,
      (acuerdo.deducciones?.comision_mp_pct == null) ? 'Comisión MercadoPago no cargada (hoy no se registra). Cárgala en el acuerdo para un cálculo real.' : null,
      (acuerdo.deducciones?.despacho_total == null) ? 'Costo real de despacho no cargado (hoy solo se cobra al cliente). Cárgalo en el acuerdo.' : null,
    ].filter(Boolean),
  })
}

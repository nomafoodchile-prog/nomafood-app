import { NextRequest, NextResponse } from 'next/server'
import { getSocioBrotes } from '@/lib/brotes/guard'
import { leerAcuerdoVigente, reunirVentasBrotes, sumarInversion } from '@/lib/brotes/datos'
import { calcularReparto } from '@/lib/brotes/reparto'
import { resolverDeducciones } from '@/lib/brotes/deducciones'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/portal/brotes/resumen?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
// KPIs del socio: ventas verificadas, clientes nuevos vs recurrentes, inversión,
// utilidad elegible y total estimado de liquidación. SOLO-LECTURA y agregados:
// nunca devuelve costo por producto, recetas, proveedores ni finanzas.
export async function GET(req: NextRequest) {
  const { esSocio, db } = await getSocioBrotes()
  if (!esSocio) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')

  const acuerdo = await leerAcuerdoVigente(db)
  const agg = await reunirVentasBrotes(db, { desde, hasta, acuerdo })
  const inv = await sumarInversion(db, { desde, hasta })

  const ded = await resolverDeducciones(db, { desde, hasta, ventasElegibles: agg.ventasElegiblesMonto })
  const reparto = calcularReparto({
    ventasElegibles: agg.ventasElegiblesMonto,
    costosOperativos: ded.totalConocido,
    inversionCompartida: inv.total,
    pctSocio: acuerdo.pctSocio,
    modalidad: acuerdo.modalidad,
    fraccionAporteSocio: acuerdo.fraccionAporteSocio,
  })

  return NextResponse.json({
    ok: true,
    periodo: { desde, hasta },
    kpis: {
      ventasVerificadas: { monto: agg.ventasVerificadasMonto, cantidad: agg.ventasPeriodo.length },
      conversiones: { monto: agg.ventasElegiblesMonto, cantidad: agg.conversiones.length },
      clientesNuevos: agg.clientesNuevos,
      clientesRecurrentes: agg.clientesRecurrentes,
      inversion: inv.total,
      utilidadElegible: reparto.resultadoDistribuible,
      gananciaNetaSocio: reparto.gananciaNetaSocio,
      totalEstimadoLiquidacion: reparto.transferenciaSocio,
      enPerdida: reparto.enPerdida,
      liquidacionProvisional: ded.provisional,
    },
    acuerdo: {
      pctSocio: acuerdo.pctSocio,
      modalidad: acuerdo.modalidad,
      definicionClienteNuevo: acuerdo.definicionClienteNuevo,
      vigenteDesde: acuerdo.fechaInicio,
      hayAcuerdoCargado: acuerdo.id !== null,
    },
  })
}

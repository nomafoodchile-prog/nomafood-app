import { NextRequest, NextResponse } from 'next/server'
import { getSocioBrotes } from '@/lib/brotes/guard'
import { leerAcuerdoVigente } from '@/lib/brotes/datos'
import { reunirInversion } from '@/lib/brotes/inversion'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/portal/brotes/inversion?desde&hasta
// Cuenta corriente de inversiones del socio (Bloque D). SOLO-LECTURA.
// Presupuesto aprobado, gasto ejecutado, por categoría, responsabilidad 70/30,
// aportes realizados/pendientes y movimientos. Sin compensaciones automáticas.
export async function GET(req: NextRequest) {
  const { esSocio, db } = await getSocioBrotes()
  if (!esSocio) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')

  const acuerdo = await leerAcuerdoVigente(db)
  const inv = await reunirInversion(db, { desde, hasta, acuerdo })

  return NextResponse.json({ ok: true, periodo: { desde, hasta }, pctSocio: acuerdo.pctSocio, ...inv })
}

import { NextRequest, NextResponse } from 'next/server'
import { getSocioBrotes } from '@/lib/brotes/guard'
import { reunirClientes } from '@/lib/brotes/clientes'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/portal/brotes/clientes?desde&hasta
// Fichas de clientes (Bloque C). SOLO-LECTURA, campos restringidos: nombre
// enmascarado, sin email/teléfono/RUT. Clasificación nuevo/histórico/recurrente
// + embudo. El socio solo ve lo de SU acuerdo (marca Brotes).
export async function GET(req: NextRequest) {
  const { esSocio, db } = await getSocioBrotes()
  if (!esSocio) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')

  const data = await reunirClientes(db, { desde, hasta })
  return NextResponse.json({ ok: true, periodo: { desde, hasta }, ...data })
}

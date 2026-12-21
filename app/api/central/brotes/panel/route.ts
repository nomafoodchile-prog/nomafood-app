import { NextRequest, NextResponse } from 'next/server'
import { getCentralUser } from '@/lib/central/guard'
import { createServerClient } from '@/lib/supabase/server'
import { reunirPanelCentral } from '@/lib/brotes/panel-central'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/central/brotes/panel?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
// Panel INTERNO de gerencia del Área Brotes/Socio. SOLO roles Central.
// Devuelve KPIs, atribución (persona/canal), ranking de vendedores, clientes
// del período (nombres completos, uso interno) y el detalle de deducciones.
export async function GET(req: NextRequest) {
  const { isAdmin } = await getCentralUser()
  if (!isAdmin) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')

  const db = createServerClient()
  const panel = await reunirPanelCentral(db, { desde, hasta })
  return NextResponse.json({ ok: true, ...panel })
}

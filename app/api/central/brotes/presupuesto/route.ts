import { NextRequest, NextResponse } from 'next/server'
import { getCentralUser } from '@/lib/central/guard'
import { createServerClient } from '@/lib/supabase/server'
import { tablaFaltante, MSG_PENDIENTE_MIGRACION } from '@/lib/brotes/errores'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/central/brotes/presupuesto  — aprueba los gastos de pauta/contenido
// PENDIENTES del período (aprobado=false → true). Solo los aprobados entran al
// reparto 70/30. SOLO roles Central.
export async function POST(req: NextRequest) {
  const { isAdmin } = await getCentralUser()
  if (!isAdmin) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }) }

  const desde = body.desde ? String(body.desde).slice(0, 10) : null
  const hasta = body.hasta ? String(body.hasta).slice(0, 10) : null
  if (!desde || !hasta) return NextResponse.json({ error: 'Falta el período (desde/hasta)' }, { status: 400 })

  const db = createServerClient()
  let q = db.from('crm_gastos').update({ aprobado: true }).eq('aprobado', false)
  q = q.gte('fecha', desde).lte('fecha', hasta)
  const { data, error } = await q.select('id, monto')
  if (error) {
    if (tablaFaltante(error)) return NextResponse.json({ ok: false, pendienteMigracion: true, mensaje: MSG_PENDIENTE_MIGRACION })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  const aprobados = (data || []).length
  const monto = (data || []).reduce((a, g) => a + (Number(g.monto) || 0), 0)
  return NextResponse.json({
    ok: true, aprobados, monto,
    mensaje: aprobados > 0 ? `${aprobados} gasto(s) aprobado(s) por ${monto.toLocaleString('es-CL')}.` : 'No había gastos pendientes de aprobar en el período.',
  })
}

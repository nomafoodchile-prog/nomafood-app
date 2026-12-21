import { NextRequest, NextResponse } from 'next/server'
import { getCentralUser } from '@/lib/central/guard'
import { createServerClient } from '@/lib/supabase/server'
import { tablaFaltante, MSG_PENDIENTE_MIGRACION } from '@/lib/brotes/errores'
import { CATALOGO_DEDUCCIONES } from '@/lib/brotes/deducciones'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ESTADOS = ['pendiente', 'no_aplicable', 'estimado', 'confirmado'] as const

// POST /api/central/brotes/deduccion  — registra el estado/valor de una deducción
// del período (append-only: el resolver lee la fila más reciente por tipo).
// SOLO roles Central. Regla dura: estimado/confirmado exigen valor ≥ 0;
// pendiente/no_aplicable no llevan valor. NUNCA inventa costos.
export async function POST(req: NextRequest) {
  const { isAdmin } = await getCentralUser()
  if (!isAdmin) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }) }

  const tipo = String(body.tipo || '').trim()
  const estado = String(body.estado || '').trim()
  const desde = body.desde ? String(body.desde).slice(0, 10) : null
  const hasta = body.hasta ? String(body.hasta).slice(0, 10) : null
  const nota = body.nota ? String(body.nota).slice(0, 500) : null

  if (!CATALOGO_DEDUCCIONES.some(d => d.codigo === tipo)) {
    return NextResponse.json({ error: 'Tipo de deducción desconocido' }, { status: 400 })
  }
  if (!(ESTADOS as readonly string[]).includes(estado)) {
    return NextResponse.json({ error: 'Estado inválido' }, { status: 400 })
  }

  let valor: number | null = null
  if (estado === 'estimado' || estado === 'confirmado') {
    const v = Number(body.valor)
    if (!isFinite(v) || v < 0) {
      return NextResponse.json({ error: 'Para "estimado" o "confirmado" hace falta un valor válido (≥ 0).' }, { status: 400 })
    }
    valor = v
  }

  const db = createServerClient()
  const { error } = await db.from('crm_deducciones').insert({
    tipo, estado, valor, periodo_desde: desde, periodo_hasta: hasta, nota,
  })
  if (error) {
    if (tablaFaltante(error)) return NextResponse.json({ ok: false, pendienteMigracion: true, mensaje: MSG_PENDIENTE_MIGRACION })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

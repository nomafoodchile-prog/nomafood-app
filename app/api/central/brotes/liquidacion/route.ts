import { NextRequest, NextResponse } from 'next/server'
import { getCentralUser } from '@/lib/central/guard'
import { createServerClient } from '@/lib/supabase/server'
import { tablaFaltante, MSG_PENDIENTE_MIGRACION } from '@/lib/brotes/errores'
import { leerAcuerdoVigente, reunirVentasBrotes, sumarInversion } from '@/lib/brotes/datos'
import { resolverDeducciones } from '@/lib/brotes/deducciones'
import { calcularReparto } from '@/lib/brotes/reparto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/central/brotes/liquidacion  — aprueba o rechaza la liquidación del
// período. SOLO roles Central. CANDADO DE SERVIDOR: aprobar está prohibido si la
// liquidación es PROVISIONAL (faltan deducciones obligatorias) — nunca se confía
// en el cliente. No mueve dinero: solo marca el estado (el pago es otro paso).
export async function POST(req: NextRequest) {
  const { isAdmin } = await getCentralUser()
  if (!isAdmin) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }) }

  const accion = String(body.accion || '').trim()  // 'aprobar' | 'rechazar'
  const desde = body.desde ? String(body.desde).slice(0, 10) : null
  const hasta = body.hasta ? String(body.hasta).slice(0, 10) : null
  const observacion = body.observacion ? String(body.observacion).slice(0, 500) : null
  if (accion !== 'aprobar' && accion !== 'rechazar') {
    return NextResponse.json({ error: 'Acción inválida (aprobar | rechazar)' }, { status: 400 })
  }
  if (!desde || !hasta) return NextResponse.json({ error: 'Falta el período (desde/hasta)' }, { status: 400 })

  const db = createServerClient()

  // Recalcular desde cero (no confiar en lo que mande el navegador)
  const acuerdo = await leerAcuerdoVigente(db)
  const agg = await reunirVentasBrotes(db, { desde, hasta, acuerdo })
  const inv = await sumarInversion(db, { desde, hasta })
  const ded = await resolverDeducciones(db, { desde, hasta, ventasElegibles: agg.ventasElegiblesMonto })
  const r = calcularReparto({
    ventasElegibles: agg.ventasElegiblesMonto,
    costosOperativos: ded.totalConocido,
    inversionCompartida: inv.total,
    pctSocio: acuerdo.pctSocio,
    modalidad: acuerdo.modalidad,
    fraccionAporteSocio: acuerdo.fraccionAporteSocio,
  })

  // CANDADO: no se aprueba una liquidación provisional
  if (accion === 'aprobar' && ded.provisional) {
    return NextResponse.json({
      error: 'No se puede aprobar: la liquidación es provisional. Confirma las deducciones obligatorias pendientes: ' +
        ded.obligatoriasPendientes.join(', '),
    }, { status: 409 })
  }

  const estado = accion === 'aprobar' ? 'aprobada' : 'rechazada'
  const fila = {
    acuerdo_id: acuerdo.id,
    periodo_desde: desde,
    periodo_hasta: hasta,
    estado,
    ventas_elegibles: agg.ventasElegiblesMonto,
    costos_operativos: ded.totalConocido,
    inversion_compartida: inv.total,
    pct_socio: acuerdo.pctSocio,
    modalidad_coinversion: acuerdo.modalidad,
    fraccion_aporte_socio: acuerdo.fraccionAporteSocio,
    margen_antes_marketing: r.margenAntesMarketing,
    resultado_distribuible: r.resultadoDistribuible,
    ganancia_neta_socio: r.gananciaNetaSocio,
    ganancia_neta_empresa: r.gananciaNetaEmpresa,
    recuperacion_socio: r.recuperacionSocio,
    transferencia_socio: r.transferenciaSocio,
    observacion_empresa: observacion,
    updated_at: new Date().toISOString(),
  }

  // ¿Ya hay una liquidación para este período? (update) si no, insert.
  try {
    const { data: existente, error: eSel } = await db
      .from('crm_liquidaciones')
      .select('id, estado')
      .eq('periodo_desde', desde).eq('periodo_hasta', hasta)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (eSel) {
      if (tablaFaltante(eSel)) return NextResponse.json({ ok: false, pendienteMigracion: true, mensaje: MSG_PENDIENTE_MIGRACION })
      return NextResponse.json({ error: eSel.message }, { status: 500 })
    }
    if (existente?.estado === 'pagada') {
      return NextResponse.json({ error: 'Esta liquidación ya fue pagada; no se puede modificar.' }, { status: 409 })
    }
    if (existente) {
      const { error } = await db.from('crm_liquidaciones').update(fila).eq('id', existente.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    } else {
      const { error } = await db.from('crm_liquidaciones').insert(fila)
      if (error) {
        if (tablaFaltante(error)) return NextResponse.json({ ok: false, pendienteMigracion: true, mensaje: MSG_PENDIENTE_MIGRACION })
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, estado, transferencia: r.transferenciaSocio })
}

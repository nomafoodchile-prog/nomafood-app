import { NextRequest, NextResponse } from 'next/server'
import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'
import { POST as crearPedidoMayorista } from '@/app/api/portal/mayoristas/[token]/pedido/route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Pedido tomado por un vendedor. NO hay un segundo sistema de pedidos: se autoriza
// y se ponen los precios en la base, y luego se usa el MISMO flujo del portal
// mayorista (interruptor de marcha blanca, stock, mínimo, IVA, despacho).
// Queda "pendiente de pago" por transferencia hasta que la Central lo confirme.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null)
  if (!b) return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 })
  const { data: r, error } = await getServerSupabase().rpc('ven_pedido_preparar', { p: { cliente_id: b.cliente_id, items: b.items, idem_key: b.idem_key } })
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : 409 })
  if (r.pedido_id) return NextResponse.json({ ok: true, pedido_id: r.pedido_id, repetido: true })

  const db = createServerClient()
  const clave = { tenant_id: r.tenant_id, idem_key: b.idem_key }
  const { data: may } = await db.from('mayoristas').select('token').eq('id', r.mayorista_id).eq('activo', true).maybeSingle()
  if (!may?.token) { await db.from('ven_pedidos').delete().match(clave); return NextResponse.json({ error: 'El cliente no tiene acceso mayorista activo' }, { status: 409 }) }
  const res = await crearPedidoMayorista(new NextRequest(req.nextUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: r.items, metodo_pago: 'transferencia', fecha_entrega_req: b.fecha_entrega_req || null, notas: [`Pedido tomado por ${r.vendedor}`, String(b.notas || '').slice(0, 500)].filter(Boolean).join(' · ') }),
  }), { params: { token: may.token } })
  const d = await res.json()
  if (!res.ok) {
    // 4xx = el flujo lo rechazó antes de crearlo: se libera la clave. 5xx = incierto: se conserva para no duplicar.
    if (res.status < 500) await db.from('ven_pedidos').delete().match(clave)
    return NextResponse.json({ error: res.status < 500 ? d.error : 'No pudimos confirmar el pedido. Revísalo en Pedidos antes de reintentar.' }, { status: res.status })
  }
  await db.from('ven_pedidos').update({ pedido_id: d.pedido_id }).match(clave)
  return NextResponse.json({ ok: true, pedido_id: d.pedido_id, numero: d.numero, total: d.total })
}

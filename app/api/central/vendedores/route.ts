import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST → crea el acceso de un vendedor o supervisor EN LA EMPRESA de quien lo crea.
export async function POST(req: NextRequest) {
  const { data: yo, error } = await getServerSupabase().rpc('ven_yo')
  if (error || !['admin', 'gerente'].includes(yo?.rol)) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  const nombre = String(b.nombre || '').trim(), email = String(b.email || '').trim().toLowerCase(), rol = b.rol === 'supervisor' ? 'supervisor' : 'vendedor'
  if (!nombre || !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: 'Nombre y correo son obligatorios' }, { status: 400 })

  const db = createServerClient()
  const { data: jefe } = await db.from('ven_miembros').select('tenant_id').eq('id', yo.id).single()
  if (!jefe) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  const password = randomBytes(9).toString('base64url')
  const { data: c, error: e } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: nombre } })
  if (e || !c?.user) return NextResponse.json({ error: /already/i.test(e?.message || '') ? 'Ya existe un usuario con ese correo' : 'No se pudo crear el usuario' }, { status: 400 })
  const p = await db.from('profiles').upsert({ id: c.user.id, role: 'Vendedor', full_name: nombre, email }, { onConflict: 'id' })
  const m = p.error ? p : await db.from('ven_miembros').insert({ tenant_id: jefe.tenant_id, profile_id: c.user.id, nombre, telefono: b.telefono || null, rol }).select('id').single()
  if (m.error) { await db.auth.admin.deleteUser(c.user.id).catch(() => {}); return NextResponse.json({ error: 'No se pudo registrar al vendedor' }, { status: 500 }) }
  return NextResponse.json({ ok: true, id: (m.data as unknown as { id: string }).id, email, password })
}

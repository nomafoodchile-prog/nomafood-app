import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Motor de alertas comerciales, aunque nadie tenga el portal abierto.
// Sin CRON_SECRET no corre (falla cerrado).
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ error: 'cron no configurado' }, { status: 503 })
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'no autorizado' }, { status: 401 })
  const { data, error } = await createServerClient().rpc('ven_motor_diario')
  if (error) { console.error('[cron/ventas]', error.message); return NextResponse.json({ error: 'fallo del motor' }, { status: 500 }) }
  return NextResponse.json({ ok: true, ...data })
}

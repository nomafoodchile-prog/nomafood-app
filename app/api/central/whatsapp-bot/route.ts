// app/api/central/whatsapp-bot/route.ts
// API del panel editable del bot de WhatsApp (Gerencia › Bot WhatsApp).
//
//   GET  → configuración actual del bot (default combinado con lo guardado) +
//          estado de conexión (IA activa, WhatsApp conectado). Solo admin.
//   POST → guarda la configuración editada (saneada) en app_config. Solo admin.
//
// SEGURIDAD: mismo candado que /api/central/config (roles de la Central). El
// cuerpo se sanea con sanitizarInfo (nunca se guarda JSON arbitrario). No toca
// pedidos ni dinero: solo textos de atención.

import { NextRequest, NextResponse } from 'next/server'
import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'
import { cargarInfoMarca, sanitizarInfo, CLAVE_INFO_WHATSAPP } from '@/lib/whatsapp/datos'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const CENTRAL_ROLES = ['SuperAdmin', 'Administracion', 'Gerencia', 'EncargadoProduccion']

async function esAdmin(): Promise<boolean> {
  const { data: { user } } = await getServerSupabase().auth.getUser()
  if (!user) return false
  const { data: profile } = await createServerClient().from('profiles').select('role').eq('id', user.id).maybeSingle()
  return CENTRAL_ROLES.includes(String(profile?.role || ''))
}

// Estado de las llaves (sin exponer su valor): solo si están configuradas.
function estadoConexion() {
  return {
    ia_activa: !!process.env.ANTHROPIC_API_KEY,
    wa_conectado:
      !!(process.env.WHATSAPP_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN) &&
      !!process.env.WHATSAPP_PHONE_NUMBER_ID,
    modelo: process.env.WHATSAPP_MODELO || process.env.AGENTE_MODELO || 'claude-haiku-5-5',
  }
}

export async function GET() {
  if (!await esAdmin()) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  const db = createServerClient()
  const info = await cargarInfoMarca(db)
  return NextResponse.json({ info, estado: estadoConexion() })
}

export async function POST(req: NextRequest) {
  if (!await esAdmin()) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  const db = createServerClient()

  let body: unknown = {}
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 })
  }

  // Aceptamos { info: {...} } o directamente {...}.
  const raw = (body && typeof body === 'object' && 'info' in (body as Record<string, unknown>))
    ? (body as Record<string, unknown>).info
    : body
  const info = sanitizarInfo(raw)

  const { error } = await db
    .from('app_config')
    .upsert({ clave: CLAVE_INFO_WHATSAPP, valor: JSON.stringify(info) }, { onConflict: 'clave' })
  if (error) {
    return NextResponse.json({ error: 'No se pudo guardar. ¿Existe la tabla app_config?' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, info, estado: estadoConexion() })
}

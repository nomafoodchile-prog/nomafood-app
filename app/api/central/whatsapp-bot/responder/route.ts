// app/api/central/whatsapp-bot/responder/route.ts
// Responder al cliente desde la Central cuando el bot derivó a una persona.
//
//   POST { alertaId, texto } → envía `texto` al cliente de esa alerta por la
//   WhatsApp Cloud API (desde el número del bot) y cierra la alerta.
//
// SEGURIDAD:
//  - Mismo candado de admin que el resto de /api/central/* (getCentralUser).
//  - El teléfono NO viene del cliente: se lee del servidor (clave de la alerta).
//  - Solo responde alertas de tipo 'whatsapp_handoff'. No toca pedidos ni dinero.
//  - Texto libre válido dentro de la ventana de 24 h de Meta (el cliente acaba
//    de escribir, así que estamos dentro).

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { getCentralUser } from '@/lib/central/guard'
import { enviarWhatsApp } from '@/lib/whatsapp/send'
import { telefonoDeAlerta, cerrarHandoff } from '@/lib/whatsapp/datos'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const u = await getCentralUser()
  if (!u.userId || !u.isAdmin) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  let body: Record<string, unknown> = {}
  try { body = (await req.json()) as Record<string, unknown> } catch { /* sin body */ }
  const alertaId = String(body.alertaId || '').trim()
  const texto = String(body.texto || '').trim()
  if (!alertaId) return NextResponse.json({ error: 'Falta la alerta.' }, { status: 400 })
  if (!texto) return NextResponse.json({ error: 'Escribe un mensaje.' }, { status: 400 })
  if (texto.length > 4096) return NextResponse.json({ error: 'El mensaje es demasiado largo.' }, { status: 400 })

  const db = createServerClient()
  const info = await telefonoDeAlerta(db, alertaId)
  if (!info) return NextResponse.json({ error: 'Alerta no encontrada o no es de WhatsApp.' }, { status: 404 })

  const envio = await enviarWhatsApp(info.telefono, texto)
  if (envio.skipped) return NextResponse.json({ error: 'WhatsApp no está conectado en este momento.' }, { status: 503 })
  if (!envio.ok) return NextResponse.json({ error: envio.error || 'No se pudo enviar el mensaje.' }, { status: 502 })

  await cerrarHandoff(db, { alertaId, telefono: info.telefono, texto })
  return NextResponse.json({ ok: true, id: envio.id })
}

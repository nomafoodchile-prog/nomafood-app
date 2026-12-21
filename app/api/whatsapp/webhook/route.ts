// app/api/whatsapp/webhook/route.ts
// Webhook de la WhatsApp Cloud API de Meta para el auto-respondedor de
// BROTES ASIÁTICOS (número comercial dedicado).
//
//   GET  → verificación del webhook de Meta (hub.challenge).
//   POST → recibe mensajes entrantes, valida la firma del App Secret,
//          genera una respuesta con el cerebro (responder.ts) y la envía.
//
// SEGURIDAD:
//  - GET exige WHATSAPP_VERIFY_TOKEN (fail-closed: sin token, no verifica).
//  - POST valida la firma HMAC-SHA256 (X-Hub-Signature-256) con
//    WHATSAPP_APP_SECRET (fail-closed: sin secret o firma inválida → 401).
//  - Solo lectura de pedidos + handoff a persona. NUNCA cobra ni modifica.
//  - Siempre responde 200 tras validar la firma (Meta reintenta ante no-200);
//    los errores de proceso se loguean, no se propagan.

import { NextRequest, NextResponse } from 'next/server'
import crypto from 'node:crypto'
import { createServerClient } from '@/lib/supabase/server'
import { generarRespuesta } from '@/lib/whatsapp/responder'
import { enviarWhatsApp } from '@/lib/whatsapp/send'
import { buscarPedidoPorTelefono, registrarAlertaHumano, registrarComunicacion, cargarInfoMarca, cargarHistorial, guardarTurnos } from '@/lib/whatsapp/datos'

export const runtime = 'nodejs' // necesitamos crypto + el cuerpo crudo
export const dynamic = 'force-dynamic'
export const revalidate = 0

// ── GET: verificación del webhook (Meta llama una sola vez al configurarlo) ──
export async function GET(req: NextRequest) {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN
  const url = new URL(req.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token')
  const challenge = url.searchParams.get('hub.challenge')

  if (!verifyToken) {
    return NextResponse.json({ error: 'webhook no configurado' }, { status: 503 })
  }
  if (mode === 'subscribe' && token === verifyToken && challenge) {
    // Meta espera el challenge en texto plano con 200.
    return new NextResponse(challenge, { status: 200, headers: { 'content-type': 'text/plain' } })
  }
  return NextResponse.json({ error: 'verificación fallida' }, { status: 403 })
}

// ── Validación de firma HMAC-SHA256 del App Secret de Meta ──
function firmaValida(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header) return false
  const esperado = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex')
  const a = Buffer.from(header)
  const b = Buffer.from(esperado)
  if (a.length !== b.length) return false
  try {
    return crypto.timingSafeEqual(a, b)
  } catch {
    return false
  }
}

// ── Extrae (teléfono, texto) de cada mensaje de texto del payload de Meta ──
interface Entrante { from: string; texto: string }
function extraerMensajes(payload: unknown): Entrante[] {
  const out: Entrante[] = []
  const entry = (payload as { entry?: unknown[] })?.entry
  if (!Array.isArray(entry)) return out
  for (const e of entry) {
    const changes = (e as { changes?: unknown[] })?.changes
    if (!Array.isArray(changes)) continue
    for (const ch of changes) {
      const value = (ch as { value?: { messages?: unknown[] } })?.value
      const messages = value?.messages
      if (!Array.isArray(messages)) continue
      for (const m of messages) {
        const msg = m as { from?: string; type?: string; text?: { body?: string } }
        const from = String(msg.from || '')
        if (!from) continue
        // Solo texto; otros tipos (imagen, audio, botón) → mensaje genérico.
        const texto = msg.type === 'text' ? String(msg.text?.body || '') : ''
        out.push({ from, texto })
      }
    }
  }
  return out
}

// ── POST: mensajes entrantes ──
export async function POST(req: NextRequest) {
  const appSecret = process.env.WHATSAPP_APP_SECRET
  if (!appSecret) {
    return NextResponse.json({ error: 'webhook no configurado' }, { status: 503 })
  }

  // Leemos el cuerpo CRUDO para poder validar la firma.
  const rawBody = await req.text()
  if (!firmaValida(rawBody, req.headers.get('x-hub-signature-256'), appSecret)) {
    return NextResponse.json({ error: 'firma inválida' }, { status: 401 })
  }

  let payload: unknown = {}
  try {
    payload = JSON.parse(rawBody)
  } catch {
    // Firma válida pero cuerpo no-JSON: respondemos 200 para no provocar reintentos.
    return NextResponse.json({ ok: true, procesados: 0 })
  }

  const mensajes = extraerMensajes(payload)
  // Procesamos best-effort; cualquier fallo se loguea pero devolvemos 200.
  if (mensajes.length) {
    const db = createServerClient()
    // Configuración editable de la marca (lo que Naty ajusta en el panel).
    // Best-effort: si falla, cargarInfoMarca devuelve el default.
    const info = await cargarInfoMarca(db)
    for (const { from, texto } of mensajes) {
      try {
        const pedido = await buscarPedidoPorTelefono(db, from)
        const efectivo = texto.trim() || 'hola' // mensaje no-texto → saludo/ayuda
        // Memoria de la conversación (para no reiniciar la pregunta cada vez).
        const historial = await cargarHistorial(db, from)
        const respuesta = await generarRespuesta(efectivo, { pedido, info, historial })

        const envio = await enviarWhatsApp(from, respuesta.texto)
        // Guardamos el turno solo si la respuesta salió (si falló el envío, el
        // cliente no la recibió: no la damos por dicha).
        if (envio.ok) {
          await guardarTurnos(db, from, { cliente: efectivo, bot: respuesta.texto })
        }
        if (!envio.ok) {
          // Observabilidad: un envío fallido NO debe ser invisible. Logueamos
          // el status + el mensaje de error de Meta (ej. 190 token, 131030
          // destinatario) sin romper el flujo; igual devolvemos 200.
          console.error('[whatsapp/webhook] envio NO ok:', {
            status: envio.status,
            error: envio.error,
            skipped: envio.skipped,
          })
        }
        await registrarComunicacion(db, { telefono: from, respuesta })
        if (respuesta.derivarHumano) {
          await registrarAlertaHumano(db, {
            telefono: from,
            mensaje: efectivo,
            pedido,
            motivo: respuesta.intencion === 'reclamo_o_pago' ? 'reclamo/pago/cambio' : respuesta.intencion,
          })
        }
      } catch (e) {
        console.error('[whatsapp/webhook] error procesando mensaje:', e)
      }
    }
  }

  return NextResponse.json({ ok: true, procesados: mensajes.length })
}

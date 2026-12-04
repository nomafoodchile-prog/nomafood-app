// lib/whatsapp/send.ts
// Envío de mensajes por la WhatsApp Cloud API de Meta (número comercial de
// Brotes Asiáticos). Reutiliza el mismo patrón que
// app/api/mayoristas/enviar-acceso/route.ts (fetch a graph.facebook.com).
//
// Variables de entorno:
//   WHATSAPP_TOKEN          (token permanente del System User de Meta)
//                           — si falta, cae a WHATSAPP_ACCESS_TOKEN (el que ya
//                             usa el envío mayorista) para no duplicar.
//   WHATSAPP_PHONE_NUMBER_ID (ID del número NUEVO dedicado del bot)
//
// Si faltan credenciales, NO lanza error: devuelve { ok:false, skipped:true }.
// Así el proyecto compila y corre "listo para enchufar" sin romper nada.

const GRAPH_VERSION = 'v21.0'

export interface EnvioResultado {
  ok: boolean
  skipped?: boolean          // no había credenciales
  status?: number
  id?: string                // id del mensaje devuelto por Meta
  error?: string
}

function token(): string | undefined {
  const t = process.env.WHATSAPP_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN
  // Evita que un placeholder de .env.example se tome como real.
  if (!t || /^(demo|changeme|tu_|placeholder)/i.test(t)) return undefined
  return t
}

// Solo dígitos; Meta espera el número internacional sin "+" (ej: 56912345678).
function soloDigitos(tel: string): string {
  return String(tel || '').replace(/[^0-9]/g, '')
}

/**
 * Envía un mensaje de texto libre por WhatsApp. El texto libre solo se puede
 * enviar dentro de la ventana de 24 h desde el último mensaje del cliente
 * (regla de Meta); como este bot responde a quien ESCRIBE primero, siempre
 * estamos dentro de la ventana.
 */
export async function enviarWhatsApp(destino: string, texto: string): Promise<EnvioResultado> {
  const accessToken = token()
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID
  const to = soloDigitos(destino)

  if (!accessToken || !phoneId) return { ok: false, skipped: true, error: 'WhatsApp sin credenciales (dormido)' }
  if (!to) return { ok: false, error: 'destino inválido' }
  if (!texto || !texto.trim()) return { ok: false, error: 'texto vacío' }

  try {
    const controller = new AbortController()
    const t = setTimeout(() => controller.abort(), 15000)
    const resp = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: texto.slice(0, 4096) },
      }),
      signal: controller.signal,
    })
    clearTimeout(t)
    if (!resp.ok) {
      let detalle = ''
      try {
        const j = (await resp.json()) as { error?: { message?: string } }
        detalle = j.error?.message || ''
      } catch { /* sin cuerpo */ }
      return { ok: false, status: resp.status, error: detalle || `HTTP ${resp.status}` }
    }
    const json = (await resp.json()) as { messages?: Array<{ id?: string }> }
    return { ok: true, status: resp.status, id: json.messages?.[0]?.id }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'error de red' }
  }
}

// ¿Hay credenciales cargadas? (útil para diagnósticos / health checks).
export function whatsappConfigurado(): boolean {
  return Boolean(token() && process.env.WHATSAPP_PHONE_NUMBER_ID)
}

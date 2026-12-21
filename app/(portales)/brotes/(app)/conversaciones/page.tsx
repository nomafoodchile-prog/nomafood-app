'use client'

import { PendientePanel } from '../_ui'

// Bloque E — Brotes Inbox (bandeja de conversaciones). DISEÑADO, no habilitado.
// Importante: aquí NO se escribe ni se toca WhatsApp; esa integración la lleva
// otra sesión. Esta sección solo observará conversaciones ya registradas.
export default function ConversacionesPage() {
  return (
    <PendientePanel
      titulo="Conversaciones"
      subtitulo="Bandeja unificada de mensajes de clientes (Brotes Inbox)."
      hara={[
        'Mostrar en una sola bandeja las conversaciones entrantes del cliente (web, formularios y, a futuro, mensajería).',
        'Filtrar por departamento (ventas, soporte) y por etapa del embudo.',
        'Marcar una conversación como atendida y vincularla a la ficha del cliente.',
        'Pausar respuestas automáticas por conversación (bot_pausado) para intervención humana.',
      ]}
      dependeDe="Es solo-lectura para el socio y NO envía mensajes. La integración de mensajería saliente (WhatsApp) la gestiona otra sesión y está fuera de este MVP."
    />
  )
}

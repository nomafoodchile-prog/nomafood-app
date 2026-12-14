'use client'

import { PendientePanel } from '../_ui'

// Bloque E — Contenido. DISEÑADO (tabla crm_contenidos), no habilitado.
export default function ContenidoPage() {
  return (
    <PendientePanel
      titulo="Contenido"
      subtitulo="Piezas de contenido producidas con la inversión del acuerdo."
      hara={[
        'Registrar fotos, videos y piezas producidas (categoría e inversión asociada).',
        'Vincular cada pieza con su campaña y su gasto en la cuenta corriente.',
        'Guardar enlaces/entregables y su estado (en producción, publicado).',
        'Servir de respaldo auditable de en qué se usó la inversión en contenido.',
      ]}
      dependeDe="Se habilita junto con Campañas: comparte el gasto ejecutado de la cuenta de inversión. No almacena archivos pesados, solo referencias."
    />
  )
}

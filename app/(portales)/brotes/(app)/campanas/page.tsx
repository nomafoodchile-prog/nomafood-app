'use client'

import { PendientePanel } from '../_ui'

// Bloque E — Campañas. DISEÑADO (tabla crm_campanas + generador UTM), no habilitado.
export default function CampanasPage() {
  return (
    <PendientePanel
      titulo="Campañas"
      subtitulo="Pauta y campañas con su presupuesto y atribución."
      hara={[
        'Listar las campañas aprobadas con su presupuesto y período.',
        'Generar enlaces con UTM consistentes para medir qué campaña trae cada venta.',
        'Conectar el gasto de cada campaña con la cuenta corriente de inversión (70/30).',
        'Mostrar conversiones atribuidas a cada campaña (clientes nuevos verificados).',
      ]}
      dependeDe="El generador de UTM ya está construido (lib/brotes/utm.ts). Falta cargar campañas reales y enlazar el gasto ejecutado; hasta entonces la sección queda reservada."
    />
  )
}

'use client'

import { Clock, Info } from 'lucide-react'

// ════════════════════════════════════════════════════════════════════════
//  Piezas de UI compartidas del portal del socio (Brotes CRM).
//  Incluye el indicador de ESTADO DEL DATO (real / prueba / provisional /
//  pendiente) pedido por gerencia, y el panel de secciones aún no habilitadas.
// ════════════════════════════════════════════════════════════════════════

export type EstadoDato = 'real' | 'prueba' | 'provisional' | 'pendiente'

const ESTADO_STYLE: Record<EstadoDato, { bg: string; fg: string; label: string }> = {
  real:        { bg: 'bg-[#eaf2ec]', fg: 'text-[#307139]', label: 'Dato real' },
  prueba:      { bg: 'bg-[#eef2ff]', fg: 'text-[#4f46e5]', label: 'Dato de prueba' },
  provisional: { bg: 'bg-[#fdf3e3]', fg: 'text-[#b5721a]', label: 'Provisional' },
  pendiente:   { bg: 'bg-[#f1efe8]', fg: 'text-[#7a7466]', label: 'Pendiente' },
}

export function EstadoBadge({ estado, texto }: { estado: EstadoDato; texto?: string }) {
  const s = ESTADO_STYLE[estado]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${s.bg} ${s.fg}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
      {texto || s.label}
    </span>
  )
}

export function SeccionHeader({ titulo, subtitulo, estado }: { titulo: string; subtitulo: string; estado?: EstadoDato }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-bold text-[#1F4D27]">{titulo}</h1>
        <p className="text-sm text-[#5b6b60]">{subtitulo}</p>
      </div>
      {estado && <div className="mt-1 shrink-0"><EstadoBadge estado={estado} /></div>}
    </div>
  )
}

// Placeholder honesto para secciones diseñadas pero NO habilitadas todavía.
// Deja claro que es maqueta y qué hará, sin aparentar datos que no existen.
export function PendientePanel({
  titulo, subtitulo, hara, dependeDe,
}: { titulo: string; subtitulo: string; hara: string[]; dependeDe?: string }) {
  return (
    <div className="p-4 space-y-5">
      <SeccionHeader titulo={titulo} subtitulo={subtitulo} estado="pendiente" />

      <div className="bg-white rounded-2xl border border-dashed border-[#d8d2c2] p-5 space-y-4">
        <div className="flex items-center gap-2 text-[#7a7466]">
          <Clock size={18} />
          <span className="text-sm font-semibold">Pendiente de habilitación</span>
        </div>
        <p className="text-sm text-[#5b6b60]">
          Esta sección ya está diseñada y reservada en el portal, pero todavía no
          muestra datos: se habilita en una etapa posterior del MVP.
        </p>

        <div>
          <p className="text-[11px] font-semibold text-[#307139] uppercase tracking-wide mb-1.5">Qué hará</p>
          <ul className="space-y-1">
            {hara.map((h, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-[#1c2b22]">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#307139] shrink-0" />{h}
              </li>
            ))}
          </ul>
        </div>

        {dependeDe && (
          <div className="flex items-start gap-2 bg-[#fdf8ef] border border-[#f0e4c8] rounded-xl px-3 py-2.5 text-xs text-[#8a6d2a]">
            <Info size={14} className="mt-0.5 shrink-0" />
            <span>{dependeDe}</span>
          </div>
        )}
      </div>
    </div>
  )
}

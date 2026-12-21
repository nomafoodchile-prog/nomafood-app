'use client'

import { PRESETS } from '@/lib/brotes/formato'

// Selector de período reutilizable por las 3 secciones.
export default function PeriodoTabs({
  value, onChange,
}: {
  value: string
  onChange: (key: 'mes' | 'mes_pasado' | 'anio' | 'todo') => void
}) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {PRESETS.map(p => (
        <button
          key={p.key}
          onClick={() => onChange(p.key)}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            value === p.key
              ? 'bg-[#307139] text-white'
              : 'bg-white text-[#5b6b60] border border-[#e4e0d4] hover:border-[#307139]'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}

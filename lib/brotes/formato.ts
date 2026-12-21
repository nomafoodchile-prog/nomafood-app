// Formato de moneda chilena (CLP, sin decimales) y helpers de período.
// Puro y client-safe (sin I/O).

export function clp(n: number | null | undefined): string {
  const v = Math.round(Number(n) || 0)
  return '$' + v.toLocaleString('es-CL')
}

export function pct(fraccion: number): string {
  return `${Math.round((fraccion || 0) * 100)}%`
}

/** Devuelve { desde, hasta } (YYYY-MM-DD) para los presets de período. */
export function rangoPreset(preset: 'mes' | 'mes_pasado' | 'anio' | 'todo'): { desde: string | null; hasta: string | null } {
  const hoy = new Date()
  const y = hoy.getFullYear()
  const m = hoy.getMonth()
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  switch (preset) {
    case 'mes': return { desde: iso(new Date(y, m, 1)), hasta: iso(new Date(y, m + 1, 0)) }
    case 'mes_pasado': return { desde: iso(new Date(y, m - 1, 1)), hasta: iso(new Date(y, m, 0)) }
    case 'anio': return { desde: iso(new Date(y, 0, 1)), hasta: iso(new Date(y, 11, 31)) }
    case 'todo': return { desde: null, hasta: null }
  }
}

export const PRESETS: { key: 'mes' | 'mes_pasado' | 'anio' | 'todo'; label: string }[] = [
  { key: 'mes', label: 'Este mes' },
  { key: 'mes_pasado', label: 'Mes pasado' },
  { key: 'anio', label: 'Este año' },
  { key: 'todo', label: 'Todo' },
]

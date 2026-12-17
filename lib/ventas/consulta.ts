// Interpreta frases del buscador con reglas fijas (sin IA).
// "restaurantes de Viña del Mar con más de 10 días sin comprar"
//   → texto "restaurantes vina mar" + filtro dias_sin_comprar = 10
export type Filtros = Partial<Record<'categoria_id' | 'comuna' | 'region' | 'actividad' | 'recompra' | 'agrupar' | 'oportunidad' | 'estado_admin' | 'potencial' | 'vendedor_id' | 'grupo', string>> & { dias_sin_comprar?: number }

const RELLENO = new Set(('a al con de del el en la las lo los que y por para sin mas muestra muestrame buscar busca clientes cliente dias dia comprar compran compra ' +
  'lleven llevan lleva tengan tienen hace pedidos pedir').split(' '))
export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export function interpretar(frase: string): { q: string; filtros: Filtros } {
  let t = norm(frase); const filtros: Filtros = {}
  const d = t.match(/(?:mas de |hace |llevan? |lleven )?(\d{1,3}) dias?(?: o mas)?(?: sin (?:comprar|pedir|pedidos|compras))?/)
  if (d && /sin (comprar|pedir|pedidos|compras)|hace|mas de/.test(t)) { filtros.dias_sin_comprar = Number(d[1]); t = t.replace(d[0], ' ') }
  for (const [re, v] of [[/\ben riesgo\b/, 'en_riesgo'], [/\binactivos?\b/, 'inactivo'], [/\brecuperados?\b/, 'recuperado'], [/\bsin primera compra\b/, 'sin_compra']] as const)
    if (re.test(t)) { filtros.actividad = v; t = t.replace(re, ' ') }
  // Una frase se limpia; un nombre corto ("El Sin Nombre") se busca tal cual.
  const frases = Object.keys(filtros).length > 0 || t.split(' ').length > 4
  const q = frases ? t.replace(/[^\p{L}\p{N}.\-+ ]/gu, ' ').split(/\s+/).filter(p => p && !RELLENO.has(p)).join(' ') : t
  return { q, filtros }
}

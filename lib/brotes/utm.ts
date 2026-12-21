// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Generador de enlaces con UTM consistentes (Bloque E). PURO.
//  Normaliza parámetros para que la atribución de WooCommerce (lib/brotes/
//  atribucion.ts) y la clasificación de clientes nuevos sean consistentes.
//  No hace I/O; se puede testear con node --test.
// ════════════════════════════════════════════════════════════════════════

export interface EntradaUtm {
  url: string                 // URL destino (landing / producto)
  source: string              // utm_source  (ej. meta, google, youtube)
  medium: string              // utm_medium  (ej. cpc, social, email)
  campaign: string            // utm_campaign
  content?: string            // utm_content  (variante/anuncio)
  term?: string               // utm_term     (keyword)
}

/** Normaliza un valor UTM: minúsculas, sin acentos, espacios → guion. */
export function normalizarUtm(valor: string): string {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // quita acentos
    .replace(/[^a-z0-9._-]+/g, '-')                    // solo seguros
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export interface ResultadoUtm {
  url: string                 // URL final con los UTM añadidos
  params: Record<string, string>
  ok: boolean
  errores: string[]
}

/**
 * Construye una URL con UTM normalizados. No pierde los query params que la URL
 * ya traía; si un UTM ya venía en la URL, lo sobreescribe con el normalizado.
 */
export function construirEnlaceUtm(entrada: EntradaUtm): ResultadoUtm {
  const errores: string[] = []
  for (const campo of ['url', 'source', 'medium', 'campaign'] as const) {
    if (!String(entrada[campo] || '').trim()) errores.push(`Falta ${campo}`)
  }

  const params: Record<string, string> = {
    utm_source: normalizarUtm(entrada.source),
    utm_medium: normalizarUtm(entrada.medium),
    utm_campaign: normalizarUtm(entrada.campaign),
  }
  if (entrada.content && entrada.content.trim()) params.utm_content = normalizarUtm(entrada.content)
  if (entrada.term && entrada.term.trim()) params.utm_term = normalizarUtm(entrada.term)

  let url = entrada.url
  try {
    const u = new URL(entrada.url)
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    url = u.toString()
  } catch {
    errores.push('URL inválida')
  }

  return { url, params, ok: errores.length === 0, errores }
}

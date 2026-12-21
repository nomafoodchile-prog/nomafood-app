// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Reglas de "venta verificada", "cliente nuevo" e identidad.
//
//  Centralizado a propósito para que Naty / el revisor puedan ajustar las
//  reglas en UN solo lugar (hoy hay supuestos documentados, no hay una columna
//  de "pagado real con comisión descontada" — ver artifact §L).
// ════════════════════════════════════════════════════════════════════════

/**
 * VENTA VERIFICADA = pago confirmado en la Central (no una conversación ni una
 * solicitud). Allowlist explícita de estados que cuentan como venta real.
 * NOTA: la verdad fina del pago (descontar comisión MercadoPago, congelar COGS)
 * aún no está registrada; estos estados son la mejor aproximación hoy.
 */
export const ESTADOS_VERIFICADOS_MAYORISTA = [
  'pagado', 'en_preparacion', 'despachado', 'entregado',
]
export const ESTADOS_VERIFICADOS_MINORISTA = [
  'pagado', 'en_ruta', 'despachado', 'entregado', 'completado',
]

export function esMayoristaVerificado(estado?: string | null, mpStatus?: string | null): boolean {
  if (String(mpStatus || '').toLowerCase() === 'approved') return true
  return ESTADOS_VERIFICADOS_MAYORISTA.includes(String(estado || ''))
}
export function esMinoristaVerificado(estado?: string | null): boolean {
  return ESTADOS_VERIFICADOS_MINORISTA.includes(String(estado || ''))
}

/**
 * Normaliza un identificador de cliente para la deduplicación básica (MVP).
 * Email → minúsculas sin espacios. RUT → solo dígitos + dv. Teléfono → solo
 * dígitos (con código país si viene). Devuelve '' si no hay nada útil.
 */
export function normalizarEmail(v?: string | null): string {
  return String(v || '').trim().toLowerCase()
}
export function normalizarRut(v?: string | null): string {
  return String(v || '').replace(/[.\-\s]/g, '').toLowerCase()
}
export function normalizarTelefono(v?: string | null): string {
  const d = String(v || '').replace(/\D/g, '')
  // Chile: normaliza a 9XXXXXXXX quitando prefijos 56 / 0.
  return d.replace(/^56/, '').replace(/^0+/, '')
}

/**
 * Clave de identidad de cliente (MVP): primer identificador disponible en orden
 * email → rut → teléfono → nombre. Así una misma persona que compró en retail y
 * mayorista con el mismo email se cuenta como UN cliente.
 */
export function claveIdentidad(c: {
  email?: string | null; rut?: string | null; telefono?: string | null; nombre?: string | null
}): string {
  const email = normalizarEmail(c.email)
  if (email) return `email:${email}`
  const rut = normalizarRut(c.rut)
  if (rut) return `rut:${rut}`
  const tel = normalizarTelefono(c.telefono)
  if (tel) return `tel:${tel}`
  const nom = String(c.nombre || '').trim().toLowerCase()
  return nom ? `nom:${nom}` : ''
}

/** Canales de origen que, por defecto, atribuyen un lead a la pauta del socio. */
export const ORIGENES_SOCIO_DEFAULT = [
  'instagram', 'facebook', 'meta', 'tiktok', 'google', 'youtube', 'ads', 'campaña', 'campana',
]

/** ¿El origen del lead cae dentro de los canales de pauta del socio? */
export function origenEsDelSocio(origen?: string | null, canales: string[] = ORIGENES_SOCIO_DEFAULT): boolean {
  const o = String(origen || '').trim().toLowerCase()
  if (!o) return false
  return canales.some(c => o.includes(c.toLowerCase()))
}

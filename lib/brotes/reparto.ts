// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Motor económico de reparto 70/30 (socio digital)
// ════════════════════════════════════════════════════════════════════════
//  Función PURA, sin I/O: recibe números, devuelve el reparto. Así se puede
//  testear al 100% y auditar sin tocar la base de datos.
//
//  Fórmula validada (Fase 0, §L del artifact de auditoría):
//
//    Ventas netas elegibles  − costos operativos       = Margen antes de marketing
//    Margen antes de marketing − inversión compartida  = Resultado distribuible
//    Resultado distribuible  → Empresa 70%  ·  Socio 30%
//
//  La "inversión compartida aprobada" se descuenta UNA sola vez, antes del
//  reparto. Las 3 modalidades de coinversión NO cambian la ganancia neta del
//  socio (siempre su 30% del distribuible); solo cambian cuánto efectivo se le
//  TRANSFIERE al liquidar, porque se le devuelve lo que haya adelantado.
//
//  Caso de prueba obligatorio (acuerdo con el socio):
//    ventas 3.000.000 − costos 1.300.000 − inversión 500.000 = distribuible 1.200.000
//    → socio 30% = 360.000 de ganancia neta en las 3 modalidades.
//    A (diferido): se transfiere 360.000
//    B (directo):  se transfiere 510.000 (360.000 + 150.000 de recuperación)
//    C (mixto 50%):se transfiere 435.000 (360.000 + 75.000 de recuperación)
// ════════════════════════════════════════════════════════════════════════

/**
 * Modalidad de coinversión en la pauta (quién pone la plata primero).
 * - `diferido`: Brotes adelanta el 100%; el socio NO aporta efectivo por
 *   adelantado (su parte ya quedó absorbida en el distribuible). DEFAULT.
 * - `directo`:  el socio adelanta el 100% de SU parte de la inversión y se la
 *   recupera al liquidar.
 * - `mixto`:    el socio adelanta una fracción de su parte (ver `fraccionAporteSocio`).
 */
export type ModalidadCoinversion = 'diferido' | 'directo' | 'mixto'

export interface EntradaReparto {
  /** Ventas netas elegibles (solo de clientes nuevos, 1ª compra verificada). CLP. */
  ventasElegibles: number
  /** Costos operativos de esas ventas (COGS + despacho real + comisión pasarela + IVA según metodología). CLP. */
  costosOperativos: number
  /** Inversión compartida aprobada del período (pauta + contenido). CLP. */
  inversionCompartida: number
  /** Participación del socio (0..1). Default 0.30 (= 30%). */
  pctSocio?: number
  /** Modalidad de coinversión. Default 'diferido'. */
  modalidad?: ModalidadCoinversion
  /**
   * Solo para modalidad 'mixto': fracción (0..1) de la PARTE del socio en la
   * inversión que el socio adelantó en efectivo. Ej: 0.5 = adelantó la mitad.
   * Ignorado en 'diferido' (=0) y 'directo' (=1).
   */
  fraccionAporteSocio?: number
}

export interface ResultadoReparto {
  // Entradas normalizadas
  ventasElegibles: number
  costosOperativos: number
  inversionCompartida: number
  pctSocio: number
  pctEmpresa: number
  modalidad: ModalidadCoinversion

  // Cascada de la fórmula
  margenAntesMarketing: number
  resultadoDistribuible: number

  // Reparto de la GANANCIA (lo que a cada parte le corresponde del distribuible)
  gananciaNetaSocio: number
  gananciaNetaEmpresa: number

  // Mecánica de la inversión y la liquidación en efectivo
  /** Parte de la inversión que económicamente corresponde al socio (= inversión × pctSocio). */
  parteInversionSocio: number
  /** Efectivo que el socio adelantó (según modalidad). */
  anticipoSocio: number
  /** Efectivo que se le devuelve al socio de lo que adelantó (= anticipoSocio). */
  recuperacionSocio: number
  /** Efectivo total a transferir al socio al liquidar (ganancia + recuperación). */
  transferenciaSocio: number

  /** true si el período no deja ganancia (distribuible ≤ 0): no se reparte nada inexistente. */
  enPerdida: boolean
}

/** Redondea a peso chileno entero (sin decimales). */
function clp(n: number): number {
  return Math.round(n)
}

/** Fracción de la parte del socio que adelanta en efectivo, según la modalidad. */
function fraccionAnticipo(modalidad: ModalidadCoinversion, fraccionMixto: number): number {
  switch (modalidad) {
    case 'diferido': return 0
    case 'directo': return 1
    case 'mixto': return Math.min(1, Math.max(0, fraccionMixto))
  }
}

/**
 * Calcula el reparto 70/30 del período. Función pura.
 *
 * Importante: la ganancia neta del socio es SIEMPRE su % del resultado
 * distribuible (la inversión ya está descontada ahí). La modalidad de
 * coinversión solo afecta la TRANSFERENCIA en efectivo, devolviéndole lo que
 * haya adelantado. La inversión nunca se descuenta dos veces.
 */
export function calcularReparto(entrada: EntradaReparto): ResultadoReparto {
  const ventasElegibles = entrada.ventasElegibles || 0
  const costosOperativos = entrada.costosOperativos || 0
  const inversionCompartida = entrada.inversionCompartida || 0
  const pctSocio = entrada.pctSocio ?? 0.30
  const pctEmpresa = 1 - pctSocio
  const modalidad: ModalidadCoinversion = entrada.modalidad ?? 'diferido'

  const margenAntesMarketing = ventasElegibles - costosOperativos
  const resultadoDistribuible = margenAntesMarketing - inversionCompartida
  const enPerdida = resultadoDistribuible <= 0

  const gananciaNetaSocio = resultadoDistribuible * pctSocio
  const gananciaNetaEmpresa = resultadoDistribuible * pctEmpresa

  const parteInversionSocio = inversionCompartida * pctSocio
  const fraccion = fraccionAnticipo(modalidad, entrada.fraccionAporteSocio ?? 0)
  const anticipoSocio = parteInversionSocio * fraccion
  const recuperacionSocio = anticipoSocio
  const transferenciaSocio = gananciaNetaSocio + recuperacionSocio

  return {
    ventasElegibles: clp(ventasElegibles),
    costosOperativos: clp(costosOperativos),
    inversionCompartida: clp(inversionCompartida),
    pctSocio,
    pctEmpresa,
    modalidad,
    margenAntesMarketing: clp(margenAntesMarketing),
    resultadoDistribuible: clp(resultadoDistribuible),
    gananciaNetaSocio: clp(gananciaNetaSocio),
    gananciaNetaEmpresa: clp(gananciaNetaEmpresa),
    parteInversionSocio: clp(parteInversionSocio),
    anticipoSocio: clp(anticipoSocio),
    recuperacionSocio: clp(recuperacionSocio),
    transferenciaSocio: clp(transferenciaSocio),
    enPerdida,
  }
}

/**
 * Método EQUIVALENTE de verificación (artifact §L, "método equivalente"):
 *   Participación previa = margen antes de marketing × pctSocio
 *   Aporte pendiente     = inversión × pctSocio − anticipos
 *   Transferencia        = participación previa − aporte pendiente
 * Debe dar exactamente la misma transferencia que `calcularReparto`. Se usa en
 * los tests como contraste independiente de la fórmula principal.
 */
export function transferenciaPorMetodoEquivalente(entrada: EntradaReparto): number {
  const ventasElegibles = entrada.ventasElegibles || 0
  const costosOperativos = entrada.costosOperativos || 0
  const inversionCompartida = entrada.inversionCompartida || 0
  const pctSocio = entrada.pctSocio ?? 0.30
  const modalidad: ModalidadCoinversion = entrada.modalidad ?? 'diferido'

  const margenAntesMarketing = ventasElegibles - costosOperativos
  const participacionPrevia = margenAntesMarketing * pctSocio
  const fraccion = fraccionAnticipo(modalidad, entrada.fraccionAporteSocio ?? 0)
  const anticipos = inversionCompartida * pctSocio * fraccion
  const aportePendiente = inversionCompartida * pctSocio - anticipos
  return Math.round(participacionPrevia - aportePendiente)
}

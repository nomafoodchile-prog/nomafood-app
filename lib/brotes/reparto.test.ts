// Tests del motor 70/30. Corre sin instalar dependencias:
//   node --test lib/brotes/reparto.test.ts
// (Node 24 hace type-stripping de TypeScript.)

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calcularReparto,
  transferenciaPorMetodoEquivalente,
  type EntradaReparto,
} from './reparto.ts'

// Caso de prueba OBLIGATORIO del acuerdo (artifact §L).
const BASE: EntradaReparto = {
  ventasElegibles: 3_000_000,
  costosOperativos: 1_300_000,
  inversionCompartida: 500_000,
}

test('cascada: margen 1.700.000 y distribuible 1.200.000', () => {
  const r = calcularReparto(BASE)
  assert.equal(r.margenAntesMarketing, 1_700_000)
  assert.equal(r.resultadoDistribuible, 1_200_000)
  assert.equal(r.enPerdida, false)
})

test('reparto: socio 360.000 / empresa 840.000 (ganancia neta)', () => {
  const r = calcularReparto(BASE)
  assert.equal(r.gananciaNetaSocio, 360_000)
  assert.equal(r.gananciaNetaEmpresa, 840_000)
  assert.equal(r.gananciaNetaSocio + r.gananciaNetaEmpresa, r.resultadoDistribuible)
})

test('parte de inversión del socio = 150.000 (30% de 500.000)', () => {
  assert.equal(calcularReparto(BASE).parteInversionSocio, 150_000)
})

// ── Las 3 modalidades: misma ganancia neta (360.000), distinta transferencia ──

test('A · diferido: se transfiere 360.000, recuperación 0', () => {
  const r = calcularReparto({ ...BASE, modalidad: 'diferido' })
  assert.equal(r.gananciaNetaSocio, 360_000)
  assert.equal(r.recuperacionSocio, 0)
  assert.equal(r.transferenciaSocio, 360_000)
})

test('B · directo: se transfiere 510.000 (360.000 + 150.000 recuperación)', () => {
  const r = calcularReparto({ ...BASE, modalidad: 'directo' })
  assert.equal(r.gananciaNetaSocio, 360_000)
  assert.equal(r.recuperacionSocio, 150_000)
  assert.equal(r.transferenciaSocio, 510_000)
})

test('C · mixto 50%: se transfiere 435.000 (360.000 + 75.000 recuperación)', () => {
  const r = calcularReparto({ ...BASE, modalidad: 'mixto', fraccionAporteSocio: 0.5 })
  assert.equal(r.gananciaNetaSocio, 360_000)
  assert.equal(r.recuperacionSocio, 75_000)
  assert.equal(r.transferenciaSocio, 435_000)
})

test('la ganancia neta del socio NO cambia entre modalidades', () => {
  const a = calcularReparto({ ...BASE, modalidad: 'diferido' }).gananciaNetaSocio
  const b = calcularReparto({ ...BASE, modalidad: 'directo' }).gananciaNetaSocio
  const c = calcularReparto({ ...BASE, modalidad: 'mixto', fraccionAporteSocio: 0.5 }).gananciaNetaSocio
  assert.equal(a, 360_000)
  assert.equal(b, 360_000)
  assert.equal(c, 360_000)
})

// ── Contraste con el método equivalente del artifact (independiente) ──

test('método equivalente da la MISMA transferencia en las 3 modalidades', () => {
  assert.equal(transferenciaPorMetodoEquivalente({ ...BASE, modalidad: 'diferido' }), 360_000)
  assert.equal(transferenciaPorMetodoEquivalente({ ...BASE, modalidad: 'directo' }), 510_000)
  assert.equal(transferenciaPorMetodoEquivalente({ ...BASE, modalidad: 'mixto', fraccionAporteSocio: 0.5 }), 435_000)
})

test('la inversión se descuenta UNA sola vez (no se duplica en diferido)', () => {
  // Trampa clásica: en 'diferido' NO hay que volver a restarle al socio su
  // parte (150.000) de su ganancia; eso sería doble descuento. Debe quedar 360.000.
  const r = calcularReparto({ ...BASE, modalidad: 'diferido' })
  assert.equal(r.transferenciaSocio, 360_000)
  assert.notEqual(r.transferenciaSocio, 360_000 - 150_000)
})

// ── Casos borde ──

test('sin ventas pero con inversión: período en pérdida, nada positivo a repartir', () => {
  const r = calcularReparto({ ventasElegibles: 0, costosOperativos: 0, inversionCompartida: 1_000_000 })
  assert.equal(r.resultadoDistribuible, -1_000_000)
  assert.equal(r.enPerdida, true)
  assert.equal(r.gananciaNetaSocio, -300_000) // responsabilidad 30% del marketing; el acuerdo decide si es exigible
})

test('todo en cero devuelve cero', () => {
  const r = calcularReparto({ ventasElegibles: 0, costosOperativos: 0, inversionCompartida: 0 })
  assert.equal(r.transferenciaSocio, 0)
  assert.equal(r.resultadoDistribuible, 0)
  assert.equal(r.enPerdida, true) // distribuible <= 0
})

test('pct configurable (ej. 80/20) sigue cuadrando', () => {
  const r = calcularReparto({ ...BASE, pctSocio: 0.20 })
  assert.equal(r.gananciaNetaSocio, 240_000)   // 1.200.000 × 20%
  assert.equal(r.gananciaNetaEmpresa, 960_000) // 1.200.000 × 80%
})

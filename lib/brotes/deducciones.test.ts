// Tests del resolver de deducciones (Bloque F). node --test lib/brotes/deducciones.test.ts

import test from 'node:test'
import assert from 'node:assert/strict'
import { resolverDeducciones } from './deducciones.ts'

// Stub mínimo de supabase-js: cada método encadena y el objeto es "awaitable".
function fakeQuery(data: unknown[]) {
  const p: any = {
    select: () => p, eq: () => p, order: () => p, lte: () => p, gte: () => p,
    then: (res: any) => Promise.resolve({ data, error: null }).then(res),
  }
  return p
}
function fakeDb(byTable: Record<string, unknown[]>) {
  return { from: (t: string) => fakeQuery(byTable[t] ?? []) } as any
}

const VENTAS = 3_000_000

test('sin datos: todo pendiente → PROVISIONAL, no asume 0 en obligatorias', async () => {
  const r = await resolverDeducciones(fakeDb({}), { ventasElegibles: VENTAS })
  assert.equal(r.provisional, true)
  assert.equal(r.completa, false)
  assert.equal(r.totalConocido, 0)
  assert.deepEqual(r.obligatoriasPendientes.sort(), ['comision_mp', 'costo_producto', 'despacho_real'])
})

test('todas las obligatorias confirmadas → NO provisional, suma correcta', async () => {
  const db = fakeDb({
    crm_deducciones: [
      { tipo: 'costo_producto', estado: 'confirmado', valor: 1_080_000, created_at: '2026-11-30' },
      { tipo: 'comision_mp',    estado: 'confirmado', valor: 0.035,     created_at: '2026-11-30' }, // pct_ventas
      { tipo: 'despacho_real',  estado: 'confirmado', valor: 115_000,   created_at: '2026-11-30' },
    ],
  })
  const r = await resolverDeducciones(db, { ventasElegibles: VENTAS })
  assert.equal(r.provisional, false)
  assert.equal(r.completa, true)
  // 1.080.000 + (3.000.000 × 0.035 = 105.000) + 115.000 = 1.300.000
  assert.equal(r.totalConocido, 1_300_000)
  assert.equal(r.obligatoriasPendientes.length, 0)
})

test('una obligatoria estimada (no confirmada) → sigue PROVISIONAL pero suma', async () => {
  const db = fakeDb({
    crm_deducciones: [
      { tipo: 'costo_producto', estado: 'confirmado', valor: 1_000_000, created_at: '2026-11-30' },
      { tipo: 'comision_mp',    estado: 'confirmado', valor: 0.035,     created_at: '2026-11-30' },
      { tipo: 'despacho_real',  estado: 'estimado',   valor: 120_000,   created_at: '2026-11-30' },
    ],
  })
  const r = await resolverDeducciones(db, { ventasElegibles: VENTAS })
  assert.equal(r.provisional, true)            // estimado no basta para aprobar
  assert.equal(r.totalConocido, 1_000_000 + 105_000 + 120_000)
})

test('no_aplicable no bloquea ni suma', async () => {
  const db = fakeDb({
    crm_deducciones: [
      { tipo: 'costo_producto', estado: 'confirmado',   valor: 900_000, created_at: '2026-11-30' },
      { tipo: 'comision_mp',    estado: 'confirmado',   valor: 0.03,    created_at: '2026-11-30' },
      { tipo: 'despacho_real',  estado: 'no_aplicable', valor: null,    created_at: '2026-11-30' },
    ],
  })
  const r = await resolverDeducciones(db, { ventasElegibles: VENTAS })
  assert.equal(r.provisional, false)
  assert.equal(r.totalConocido, 900_000 + 90_000)
})

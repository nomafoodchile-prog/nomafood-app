// node --test supabase/test/portal-ventas/reglas.mjs  (Node 24 lee .ts directamente)
import test from 'node:test'
import assert from 'node:assert/strict'
import { interpretar } from '../../../lib/ventas/consulta.ts'
import { rutFormato, rutValido } from '../../../lib/ventas/rut.ts'
test('frase con días y lugar', () => assert.deepEqual(interpretar('restaurantes de Viña del Mar con más de 10 días sin comprar'), { q: 'restaurantes vina mar', filtros: { dias_sin_comprar: 10 } }))
test('frase con estado', () => assert.deepEqual(interpretar('cafeterías en riesgo'), { q: 'cafeterias', filtros: { actividad: 'en_riesgo' } }))
test('un nombre corto se busca tal cual', () => assert.deepEqual(interpretar('El Sin Nombre'), { q: 'el sin nombre', filtros: {} }))
test('RUT válido, con K, inválido y formato', () => { assert(rutValido('76.123.456-0')); assert(rutValido('1000005-K')); assert(!rutValido('76.123.456-1')); assert(!rutValido('')); assert.equal(rutFormato('761234560'), '76.123.456-0') })

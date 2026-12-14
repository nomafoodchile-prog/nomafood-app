// Test de autorización del portal del socio (Bloque A). node --test
// Verifica la DECISIÓN de acceso para cada rol, y que SocioBrotes jamás esté en
// CENTRAL_ROLES. No requiere sesión real (la lógica está extraída a función pura).
//
// Importa el núcleo PURO (./guard-core), no ./guard: guard.ts importa módulos con
// el alias '@/' que el runner de node (type-stripping) no resuelve. La invariante
// "SocioBrotes ∉ CENTRAL_ROLES" se comprueba leyendo el ARCHIVO real de la Central
// (lib/central/guard.ts) como texto, en vez de importarlo (también usa '@/').

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { decidirAccesoSocio, esRolSocio, ROL_SOCIO } from './guard-core.ts'

const ROLES_CENTRALES = ['SuperAdmin', 'Administracion', 'Gerencia', 'EncargadoProduccion', 'Armado']
const ROLES_EXTERNOS = ['Chofer', 'Operario', 'Mayorista', 'Contador', 'Comercial']

test('solo el rol exacto SocioBrotes es socio', () => {
  assert.equal(esRolSocio('SocioBrotes'), true)
  assert.equal(esRolSocio('sociobrotes'), false)   // sensible a mayúsculas
  assert.equal(esRolSocio('SocioBrotes '), false)  // sin trim accidental
  assert.equal(esRolSocio(null), false)
  assert.equal(esRolSocio(''), false)
})

test('Administradora / roles internos NO acceden al portal del socio', () => {
  for (const r of ROLES_CENTRALES) {
    assert.equal(decidirAccesoSocio({ userId: 'u1', role: r }).esSocio, false, `${r} no debe ser socio`)
  }
})

test('otros roles externos (chofer, mayorista, etc.) NO acceden', () => {
  for (const r of ROLES_EXTERNOS) {
    assert.equal(decidirAccesoSocio({ userId: 'u1', role: r }).esSocio, false, `${r} no debe ser socio`)
  }
})

test('usuario sin sesión (userId null) NO accede aunque el rol diga socio', () => {
  assert.equal(decidirAccesoSocio({ userId: null, role: 'SocioBrotes' }).esSocio, false)
})

test('un SocioBrotes autenticado SÍ accede', () => {
  assert.equal(decidirAccesoSocio({ userId: 'u-socio', role: ROL_SOCIO }).esSocio, true)
})

test('SEGURIDAD: SocioBrotes NUNCA está en CENTRAL_ROLES (archivo real de la Central)', () => {
  // Leemos el archivo real lib/central/guard.ts y extraemos el literal
  // CENTRAL_ROLES = [...] para comprobar, sobre el código de producción, que el
  // rol del socio no quedó colado en el allowlist administrativo.
  const aqui = dirname(fileURLToPath(import.meta.url))
  const fuente = readFileSync(join(aqui, '..', 'central', 'guard.ts'), 'utf8')
  const m = fuente.match(/CENTRAL_ROLES\s*=\s*\[([^\]]*)\]/)
  assert.ok(m, 'no se encontró el literal CENTRAL_ROLES en lib/central/guard.ts')
  const roles = m[1].split(',').map(s => s.trim().replace(/^['"`]|['"`]$/g, '')).filter(Boolean)
  assert.ok(roles.length > 0, 'CENTRAL_ROLES vacío o no parseable')
  assert.equal(roles.includes(ROL_SOCIO), false, 'SocioBrotes NO debe estar en CENTRAL_ROLES')
  assert.equal(roles.includes('SocioBrotes'), false)
})

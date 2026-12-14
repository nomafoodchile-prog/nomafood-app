// Test del generador de UTM (Bloque E). node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import { construirEnlaceUtm, normalizarUtm } from './utm.ts'

test('normaliza: minúsculas, sin acentos, espacios a guion', () => {
  assert.equal(normalizarUtm('Promoción Verano'), 'promocion-verano')
  assert.equal(normalizarUtm('  Meta Ads  '), 'meta-ads')
  assert.equal(normalizarUtm('Año Nuevo!!'), 'ano-nuevo')
})

test('construye URL con los UTM obligatorios normalizados', () => {
  const r = construirEnlaceUtm({
    url: 'https://brotesasiaticos.cl/producto/kimchi',
    source: 'Meta', medium: 'CPC', campaign: 'Lanzamiento Verano',
  })
  assert.equal(r.ok, true)
  const u = new URL(r.url)
  assert.equal(u.searchParams.get('utm_source'), 'meta')
  assert.equal(u.searchParams.get('utm_medium'), 'cpc')
  assert.equal(u.searchParams.get('utm_campaign'), 'lanzamiento-verano')
})

test('conserva query previos y agrega content/term opcionales', () => {
  const r = construirEnlaceUtm({
    url: 'https://brotesasiaticos.cl/?ref=home',
    source: 'youtube', medium: 'social', campaign: 'reels', content: 'Anuncio A', term: 'kimchi casero',
  })
  const u = new URL(r.url)
  assert.equal(u.searchParams.get('ref'), 'home')
  assert.equal(u.searchParams.get('utm_content'), 'anuncio-a')
  assert.equal(u.searchParams.get('utm_term'), 'kimchi-casero')
})

test('sobreescribe un UTM que ya venía en la URL', () => {
  const r = construirEnlaceUtm({
    url: 'https://brotesasiaticos.cl/?utm_source=viejo',
    source: 'meta', medium: 'cpc', campaign: 'x',
  })
  assert.equal(new URL(r.url).searchParams.get('utm_source'), 'meta')
})

test('marca error si falta un campo obligatorio o la URL es inválida', () => {
  const r1 = construirEnlaceUtm({ url: 'https://x.cl', source: '', medium: 'cpc', campaign: 'x' })
  assert.equal(r1.ok, false)
  assert.ok(r1.errores.some(e => e.includes('source')))

  const r2 = construirEnlaceUtm({ url: 'no-es-url', source: 'meta', medium: 'cpc', campaign: 'x' })
  assert.equal(r2.ok, false)
  assert.ok(r2.errores.includes('URL inválida'))
})

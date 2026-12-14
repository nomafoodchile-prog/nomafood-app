// Tests del parser de atribución WooCommerce (Bloque B). node --test

import test from 'node:test'
import assert from 'node:assert/strict'
import { parseAtribucionWoo } from './atribucion.ts'

test('WooCommerce Order Attribution nativo (meta_data) + pago verificado', () => {
  const r = parseAtribucionWoo({
    wc_order_id: 10427, estado: 'processing',
    meta_data: [
      { key: '_wc_order_attribution_utm_source', value: 'instagram' },
      { key: '_wc_order_attribution_utm_medium', value: 'paid_social' },
      { key: '_wc_order_attribution_utm_campaign', value: 'brotes_nov' },
      { key: '_wc_order_attribution_source_type', value: 'utm' },
    ],
  })
  assert.equal(r.utm_source, 'instagram')
  assert.equal(r.utm_campaign, 'brotes_nov')
  assert.equal(r.pago_verificado, true)
  assert.equal(r.estado_atribucion, 'verificada')
  assert.equal(r.evento_key, 'wc:10427:processing')
})

test('objeto atribucion explícito con click-ids', () => {
  const r = parseAtribucionWoo({
    id: 55, estado: 'completed',
    atribucion: { source: 'google', medium: 'cpc', campaign: 'search_brotes', gclid: 'ABC123', visitor_id: 'v-9' },
  })
  assert.equal(r.utm_source, 'google')
  assert.equal(r.gclid, 'ABC123')
  assert.equal(r.visitor_id, 'v-9')
  assert.equal(r.estado_atribucion, 'verificada')
})

test('riesgo "cancelado falso": estado cancelled NO es venta', () => {
  const r = parseAtribucionWoo({ wc_order_id: 1, estado: 'cancelled', atribucion: { source: 'instagram' } })
  assert.equal(r.pago_verificado, false)
  assert.equal(r.estado_atribucion, 'rechazada')
})

test('pago pendiente/on-hold → no verificado, atribución pendiente', () => {
  assert.equal(parseAtribucionWoo({ wc_order_id: 2, estado: 'pending' }).pago_verificado, false)
  assert.equal(parseAtribucionWoo({ wc_order_id: 2, estado: 'on-hold', atribucion: { source: 'x' } }).estado_atribucion, 'pendiente')
})

test('pago verificado pero SIN origen demostrable → desconocida (no comisiona auto)', () => {
  const r = parseAtribucionWoo({ wc_order_id: 3, estado: 'completed' })
  assert.equal(r.pago_verificado, true)
  assert.equal(r.estado_atribucion, 'desconocida')
})

test('idempotencia: mismo pedido+estado da la misma evento_key', () => {
  const a = parseAtribucionWoo({ wc_order_id: 99, estado: 'processing' })
  const b = parseAtribucionWoo({ wc_order_id: 99, estado: 'processing' })
  assert.equal(a.evento_key, b.evento_key)
  // distinto estado → distinta key (permite ordenar eventos)
  const c = parseAtribucionWoo({ wc_order_id: 99, estado: 'completed' })
  assert.notEqual(a.evento_key, c.evento_key)
})

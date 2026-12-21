-- ════════════════════════════════════════════════════════════════════════
--  Brotes CRM — SEED de PRUEBA (datos 100% ficticios, SIN PII real).
--
--  ⚠️  NO APLICAR A PRODUCCIÓN. Solo para la BD de prueba local (ver RUNBOOK).
--
--  Reproduce, end-to-end sobre datos reales de tablas, el CASO CANÓNICO del
--  motor 70/30 (el mismo que valida lib/brotes/reparto.test.ts):
--     ventas elegibles = 3.000.000
--     costos operativos = 1.300.000   (COGS 1.000.000 + MP 4%·3MM=120.000 + despacho 180.000)
--     inversión aprobada = 500.000
--     → resultado distribuible = 1.200.000
--     → socio 30% = 360.000  (modalidad diferida: anticipo 0, recuperación 0)
--     → transferencia estimada al socio = 360.000
--
--  Período de prueba: diciembre 2026 (para que la vista "mes" lo muestre).
--  Nombres/datos de cliente: inventados ("Cliente Prueba Uno"). No usar datos
--  reales de clientes de Brotes en esta BD.
-- ════════════════════════════════════════════════════════════════════════

begin;

-- ── Usuario socio de prueba (el guard valida profiles.role = 'SocioBrotes') ──
insert into public.profiles (id, role) values
  ('11111111-1111-1111-1111-111111111111', 'SocioBrotes'),
  ('22222222-2222-2222-2222-222222222222', 'Gerencia')      -- contraste: NO es socio
on conflict (id) do update set role = excluded.role;

-- ── Acuerdo vigente (30% socio, coinversión diferida) ──
insert into public.crm_acuerdos
  (id, version, activo, pct_socio, modalidad_coinversion, fraccion_aporte_socio,
   definicion_cliente_nuevo, fecha_inicio, origenes_socio, marca_like)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 1, true, 0.30, 'diferido', 0,
   'primera_compra', date '2026-01-01', array['socio_brotes']::text[], 'Brotes%')
on conflict (id) do nothing;

-- ── Producto marca Brotes (costo para COGS estimado) ──
insert into public.products (id, marca, costo_total) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Brotes Asiáticos', 500000)
on conflict (id) do nothing;

-- ── Cliente mayorista NUEVO + su origen (atribuido al socio) ──
insert into public.mayoristas (id, nombre, email, rut, telefono) values
  ('cccccccc-0000-0000-0000-000000000001', 'Cliente Prueba Uno', 'prueba.uno@example.test', '11111111-1', '+56900000001')
on conflict (id) do nothing;

insert into public.access_requests (id, mayorista_id, origen) values
  ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'socio_brotes')
on conflict (id) do nothing;

-- ── Pedido mayorista verificado (pago aprobado), total 3.000.000 ──
insert into public.mayorista_pedidos
  (id, numero_pedido, estado, mp_status, total, created_at, mayorista_id)
values
  ('eeeeeeee-0000-0000-0000-000000000001', 'MAY-0001', 'pagado', 'approved', 3000000,
   timestamptz '2026-12-05 12:00:00-03', 'cccccccc-0000-0000-0000-000000000001')
on conflict (id) do nothing;

insert into public.mayorista_pedido_items (mayorista_pedido_id, producto_id, cantidad) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 1);

-- ── Inversión aprobada del período: 500.000 (adelantada por la empresa) ──
insert into public.crm_gastos
  (acuerdo_id, fecha, categoria, descripcion, monto, financiado_por, aporte_socio, aprobado)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', date '2026-12-03', 'pauta',
   'Meta Ads — campaña diciembre (prueba)', 500000, 'empresa', 0, true);

-- ── Deducciones del período, TODAS las obligatorias confirmadas ──
--  (así la liquidación sale COMPLETA; cambia alguna a 'pendiente' para ver provisional)
insert into public.crm_deducciones (acuerdo_id, periodo_desde, periodo_hasta, tipo, estado, valor, nota) values
  ('aaaaaaaa-0000-0000-0000-000000000001', date '2026-12-01', date '2026-12-31', 'costo_producto', 'confirmado', 1000000, 'COGS real del período (prueba)'),
  ('aaaaaaaa-0000-0000-0000-000000000001', date '2026-12-01', date '2026-12-31', 'comision_mp',    'confirmado', 0.0400,  'Comisión MercadoPago 4% (prueba)'),
  ('aaaaaaaa-0000-0000-0000-000000000001', date '2026-12-01', date '2026-12-31', 'despacho_real',  'confirmado', 180000,  'Despacho real del período (prueba)');

commit;

-- ── Verificación rápida (ejecutar aparte si se desea) ──
--   select pct_socio, modalidad_coinversion from public.crm_acuerdos where activo;
--   Endpoint esperado /api/portal/brotes/liquidacion (mes 2026-12):
--     cascada.ventasElegibles = 3000000
--     cascada.costosOperativos = 1300000
--     cascada.inversionCompartida = 500000
--     cascada.resultadoDistribuible = 1200000
--     reparto.gananciaNetaSocio = 360000
--     liquidacionSocio.transferenciaSocio = 360000
--     estado = 'completa'

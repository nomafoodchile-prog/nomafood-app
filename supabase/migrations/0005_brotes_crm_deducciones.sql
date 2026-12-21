-- ============================================================================
-- MIGRACIÓN 0005 — Estructura flexible de deducciones económicas (Brotes CRM)
-- ============================================================================
-- Prepara el andamiaje para incorporar DESPUÉS, sin inventar valores hoy:
--   costo real de producto por venta, costo histórico de fabricación, comisión
--   MercadoPago, comisiones de otras pasarelas, despacho real, IVA, devoluciones,
--   contracargos y otras deducciones autorizadas.
--
-- CLAVE: diferencia estados  pendiente / no_aplicable / estimado / confirmado.
-- Una deducción OBLIGATORIA en estado 'pendiente' (valor desconocido) obliga a
-- que la liquidación del período sea PROVISIONAL/INCOMPLETA (no se aprueba ni
-- se paga). "Desconocido" NUNCA se asume 0.
--
-- Aditiva, idempotente. NO toca recetas, costos ni webhooks de la Central.
-- NO aplicada a producción.
-- ============================================================================

begin;

-- Catálogo de tipos de deducción, con si es OBLIGATORIA para liquidar.
create table if not exists public.crm_deduccion_tipos (
  codigo        text primary key,
  nombre        text not null,
  obligatoria   boolean not null default false,
  -- 'monto' (CLP absoluto del período) | 'pct_ventas' (fracción sobre ventas elegibles)
  modo          text not null default 'monto',
  orden         int not null default 100,
  activo        boolean not null default true
);

insert into public.crm_deduccion_tipos (codigo, nombre, obligatoria, modo, orden) values
  ('costo_producto',   'Costo real de producto por venta (COGS)', true,  'monto',      10),
  ('cogs_historico',   'Costo histórico de fabricación',          false, 'monto',      20),
  ('comision_mp',      'Comisión MercadoPago',                    true,  'pct_ventas', 30),
  ('comision_pasarela','Comisión de otras pasarelas',             false, 'pct_ventas', 40),
  ('despacho_real',    'Costo real de despacho',                  true,  'monto',      50),
  ('iva',              'IVA según metodología aprobada',          false, 'monto',      60),
  ('devolucion',       'Devoluciones',                            false, 'monto',      70),
  ('contracargo',      'Contracargos',                            false, 'monto',      80),
  ('otra',             'Otra deducción autorizada',               false, 'monto',      90)
on conflict (codigo) do nothing;

-- Deducciones por período/acuerdo, con ESTADO y valor (si se conoce).
create table if not exists public.crm_deducciones (
  id            uuid primary key default gen_random_uuid(),
  acuerdo_id    uuid references public.crm_acuerdos(id) on delete set null,
  periodo_desde date,
  periodo_hasta date,
  tipo          text not null references public.crm_deduccion_tipos(codigo),
  -- pendiente | no_aplicable | estimado | confirmado
  estado        text not null default 'pendiente',
  -- valor conocido (NULL mientras 'pendiente'): interpretado según tipo.modo
  valor         numeric(14,4),
  nota          text,
  comprobante_url text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint crm_deducciones_estado_chk
    check (estado in ('pendiente','no_aplicable','estimado','confirmado')),
  -- Coherencia: si hay valor, no puede estar 'pendiente'; 'no_aplicable' no lleva valor.
  constraint crm_deducciones_valor_chk
    check (
      (estado = 'pendiente'    and valor is null) or
      (estado = 'no_aplicable' and valor is null) or
      (estado in ('estimado','confirmado') and valor is not null)
    )
);
create index if not exists idx_crm_ded_periodo on public.crm_deducciones(periodo_desde, periodo_hasta);
create index if not exists idx_crm_ded_estado  on public.crm_deducciones(estado);

alter table public.crm_deduccion_tipos enable row level security;
alter table public.crm_deducciones     enable row level security;
-- Sin políticas: acceso solo vía service-role en /api/portal/brotes/*.

commit;

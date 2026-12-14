-- ============================================================================
-- MIGRACIÓN 0004 — Tablas del Brotes CRM (acuerdo + economía del socio)
-- ============================================================================
-- Tablas NUEVAS, aditivas y prefijadas `crm_*`. NO alteran ninguna tabla
-- existente. Rollback simple: estas tablas quedan inertes (DROP si se quiere).
--
-- Reusan por IDENTIFICADOR (no copian) las entidades de la Central:
--   mayoristas, access_requests, mayorista_pedidos, minorista_pedidos,
--   fin_movimientos, products.costo_total.
--
-- RLS ENABLED en todas: las APIs del portal usan service-role (bypass), y
-- ningún rol anónimo/autenticado tiene política de lectura directa. El candado
-- real vive en los endpoints /api/portal/brotes/*.
--
-- Idempotente. Recomendado: correr primero en una copia de prueba.
-- ============================================================================

begin;

-- ── 1. Acuerdo comercial con el socio (VERSIONADO) ──────────────────────────
-- Cada cambio de condiciones crea una fila nueva con `version`. La vigente es
-- la de mayor `version` activa. Guarda: %, definición de cliente nuevo,
-- modalidad de coinversión, canales de pauta y deducciones autorizadas.
create table if not exists public.crm_acuerdos (
  id                      uuid primary key default gen_random_uuid(),
  version                 int  not null default 1,
  nombre                  text not null default 'Acuerdo socio Brotes',
  activo                  boolean not null default true,

  -- Reparto
  pct_socio               numeric(5,4) not null default 0.30,   -- 0.30 = 30%
  -- Modalidad de coinversión por defecto: 'diferido' | 'directo' | 'mixto'
  modalidad_coinversion   text not null default 'diferido',
  fraccion_aporte_socio   numeric(5,4) not null default 0,       -- solo para 'mixto'

  -- Definición de "cliente nuevo": 'primera_compra' (decisión de Naty) o
  -- 'ventana_dias' (alternativa futura con `ventana_dias`).
  definicion_cliente_nuevo text not null default 'primera_compra',
  ventana_dias            int,                                   -- usado solo si 'ventana_dias'

  -- Línea base: ventas anteriores a esta fecha son de clientes históricos.
  fecha_inicio            date not null default (now() at time zone 'America/Santiago')::date,

  -- Canales de origen que atribuyen al socio (si vacío, usa el default del código).
  origenes_socio          text[] not null default array[]::text[],

  -- Metodología de deducciones autorizadas (jsonb libre para el MVP: ej.
  -- {"comision_mp_pct":0.0349,"despacho_real":true,"iva":false}).
  deducciones             jsonb not null default '{}'::jsonb,

  -- Alcance de marca (LIKE sobre products.marca / minorista_pedidos.marca).
  marca_like              text not null default 'Brotes%',

  notas                   text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists idx_crm_acuerdos_activo on public.crm_acuerdos(activo, version desc);

-- ── 2. Atribución mínima venta ↔ cliente ↔ origen ───────────────────────────
-- MVP: marca explícitamente qué cliente/venta se atribuye al socio. Sirve de
-- override cuando el origen no se puede inferir de access_requests.origen.
create table if not exists public.crm_atribucion (
  id                 uuid primary key default gen_random_uuid(),
  acuerdo_id         uuid references public.crm_acuerdos(id) on delete set null,
  -- Identidad de cliente normalizada (email:/rut:/tel:/nom:) — ver lib/brotes/ventas.ts
  clave_identidad    text not null,
  -- Venta de origen (una de las dos). Guardamos el id crudo del pedido.
  mayorista_pedido_id uuid references public.mayorista_pedidos(id) on delete cascade,
  minorista_pedido_id uuid,   -- minorista_pedidos no tiene migración versionada (TD-3)
  origen             text,                      -- instagram / google / campaña / ...
  es_cliente_nuevo   boolean not null default false,
  atribuido_al_socio boolean not null default false,
  revisado           boolean not null default false,  -- dedup/atribución dudosa → revisión manual
  monto              numeric(14,2) not null default 0,
  fecha              date,
  created_at         timestamptz not null default now()
);
create index if not exists idx_crm_atrib_ident  on public.crm_atribucion(clave_identidad);
create index if not exists idx_crm_atrib_socio  on public.crm_atribucion(atribuido_al_socio, fecha);

-- ── 3. Gastos compartidos (pauta, contenido…) ───────────────────────────────
create table if not exists public.crm_gastos (
  id            uuid primary key default gen_random_uuid(),
  acuerdo_id    uuid references public.crm_acuerdos(id) on delete set null,
  fecha         date not null default (now() at time zone 'America/Santiago')::date,
  categoria     text not null default 'pauta',        -- pauta / contenido / herramienta / otro
  descripcion   text,
  monto         numeric(14,2) not null default 0,
  -- Quién financió el gasto por adelantado: 'empresa' | 'socio' | 'mixto'
  financiado_por text not null default 'empresa',
  -- Si financiado_por='mixto', cuánto puso el socio en efectivo.
  aporte_socio  numeric(14,2) not null default 0,
  aprobado      boolean not null default false,       -- solo los aprobados entran al reparto
  comprobante_url text,
  created_at    timestamptz not null default now()
);
create index if not exists idx_crm_gastos_fecha on public.crm_gastos(fecha);
create index if not exists idx_crm_gastos_aprob on public.crm_gastos(aprobado, fecha);

-- ── 4. Cuenta corriente del socio (movimientos auditables) ──────────────────
-- Inmutable por convención: los ajustes son filas nuevas, no updates.
create table if not exists public.crm_cuenta_socio (
  id          uuid primary key default gen_random_uuid(),
  fecha       date not null default (now() at time zone 'America/Santiago')::date,
  tipo        text not null,              -- aporte / recuperacion / liquidacion / ajuste
  descripcion text,
  -- Signo: + a favor del socio, − en contra.
  monto       numeric(14,2) not null default 0,
  liquidacion_id uuid,
  ref_tipo    text,
  ref_id      uuid,
  created_at  timestamptz not null default now()
);
create index if not exists idx_crm_cuenta_fecha on public.crm_cuenta_socio(fecha);

-- ── 5. Liquidaciones (el motor 70/30 materializado por período) ─────────────
create table if not exists public.crm_liquidaciones (
  id                    uuid primary key default gen_random_uuid(),
  acuerdo_id            uuid references public.crm_acuerdos(id) on delete set null,
  periodo_desde         date not null,
  periodo_hasta         date not null,
  estado                text not null default 'borrador',  -- borrador / aprobada / pagada

  -- Entradas del motor (congeladas al generar la liquidación)
  ventas_elegibles      numeric(14,2) not null default 0,
  costos_operativos     numeric(14,2) not null default 0,
  inversion_compartida  numeric(14,2) not null default 0,
  pct_socio             numeric(5,4) not null default 0.30,
  modalidad_coinversion text not null default 'diferido',
  fraccion_aporte_socio numeric(5,4) not null default 0,

  -- Resultados del motor (ver lib/brotes/reparto.ts)
  margen_antes_marketing numeric(14,2) not null default 0,
  resultado_distribuible numeric(14,2) not null default 0,
  ganancia_neta_socio    numeric(14,2) not null default 0,
  ganancia_neta_empresa  numeric(14,2) not null default 0,
  recuperacion_socio     numeric(14,2) not null default 0,
  transferencia_socio    numeric(14,2) not null default 0,

  observacion_empresa   text,
  observacion_socio     text,
  comprobante_url       text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists idx_crm_liq_periodo on public.crm_liquidaciones(periodo_desde, periodo_hasta);
create index if not exists idx_crm_liq_estado  on public.crm_liquidaciones(estado);

-- ── RLS: habilitada, sin políticas permisivas (solo service-role entra) ─────
alter table public.crm_acuerdos      enable row level security;
alter table public.crm_atribucion    enable row level security;
alter table public.crm_gastos        enable row level security;
alter table public.crm_cuenta_socio  enable row level security;
alter table public.crm_liquidaciones enable row level security;

-- (Intencionalmente SIN políticas para anon/authenticated. El acceso del socio
--  pasa solo por /api/portal/brotes/* con service-role, que fuerza el alcance.)

commit;

-- ============================================================================
-- MIGRACIÓN 0007 — Atribución enriquecida (Brotes CRM) — Bloque B
-- ============================================================================
-- Extiende crm_atribucion (creada en 0004) con los campos del contrato de
-- atribución de WooCommerce/anuncios, SEPARANDO el origen analítico de la
-- elegibilidad económica del socio. Aditiva (ADD COLUMN IF NOT EXISTS),
-- idempotente. NO modifica /api/minorista/pedido ni la web productiva.
-- NO aplicada a producción.
-- ============================================================================

begin;

alter table public.crm_atribucion add column if not exists contacto_id uuid references public.crm_contactos(id) on delete set null;
-- UTM / anuncio
alter table public.crm_atribucion add column if not exists utm_source   text;
alter table public.crm_atribucion add column if not exists utm_medium   text;
alter table public.crm_atribucion add column if not exists utm_campaign text;
alter table public.crm_atribucion add column if not exists utm_content  text;
alter table public.crm_atribucion add column if not exists utm_term     text;
-- Click-ids publicitarios
alter table public.crm_atribucion add column if not exists gclid        text;   -- Google
alter table public.crm_atribucion add column if not exists fbclid       text;   -- Meta
alter table public.crm_atribucion add column if not exists ctwa_clid    text;   -- Click-to-WhatsApp
alter table public.crm_atribucion add column if not exists visitor_id   text;   -- web_visits
-- Primer / último contacto identificable + evidencia
alter table public.crm_atribucion add column if not exists primer_contacto_at timestamptz;
alter table public.crm_atribucion add column if not exists ultimo_contacto_at timestamptz;
alter table public.crm_atribucion add column if not exists evidencia    jsonb not null default '{}'::jsonb;
-- Separación analítico vs económico + estado de verificación del pago
alter table public.crm_atribucion add column if not exists origen_analitico text;  -- para optimizar (no comisiona por sí solo)
alter table public.crm_atribucion add column if not exists pago_verificado  boolean not null default false;
alter table public.crm_atribucion add column if not exists estado_atribucion text not null default 'pendiente'; -- pendiente|verificada|desconocida|rechazada
-- Anti-duplicados / fuera de orden (idempotencia por evento)
alter table public.crm_atribucion add column if not exists evento_key   text;   -- ej. wc_order_id:estado
alter table public.crm_atribucion add column if not exists evento_ts    timestamptz;

create unique index if not exists uq_crm_atrib_evento on public.crm_atribucion(evento_key) where evento_key is not null;
create index if not exists idx_crm_atrib_utm on public.crm_atribucion(utm_source, utm_campaign);

commit;

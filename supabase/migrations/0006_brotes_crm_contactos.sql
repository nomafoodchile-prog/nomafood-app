-- ============================================================================
-- MIGRACIÓN 0006 — Identidad unificada de clientes (Brotes CRM) — Bloque C
-- ============================================================================
-- Ficha de contacto comercial unificada que DEDUPLICA mayoristas + compradores
-- retail por email / teléfono normalizado / RUT. No duplica las entidades de la
-- Central: las referencia por id. Coincidencias dudosas → revisión manual.
-- Aditiva, idempotente. NO aplicada a producción.
-- ============================================================================

begin;

create table if not exists public.crm_contactos (
  id              uuid primary key default gen_random_uuid(),
  -- Clave de identidad normalizada (email:/rut:/tel:/nom:) — ver lib/brotes/ventas.ts
  clave_identidad text not null unique,
  nombre          text,
  email           text,
  telefono        text,
  rut             text,
  -- Vínculos opcionales a las entidades de la Central (sin copiarlas)
  mayorista_id    uuid references public.mayoristas(id) on delete set null,
  -- Clasificación comercial
  tipo_cliente    text,                       -- minorista | mayorista | mixto
  segmento        text,                       -- nuevo | historico | recurrente
  -- Adquisición / atribución (se llena desde crm_atribucion)
  origen          text,
  campana         text,
  fecha_registro  date,
  primera_compra_valida date,
  -- Embudo comercial simple
  etapa_embudo    text not null default 'oportunidad', -- oportunidad|interesado|registrado|pedido|conversion
  -- Elegibilidad económica para el socio
  elegible_socio  boolean not null default false,
  revision_manual boolean not null default false,       -- dedup/atribución dudosa
  notas           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_crm_contactos_email on public.crm_contactos(lower(email));
create index if not exists idx_crm_contactos_rut   on public.crm_contactos(rut);
create index if not exists idx_crm_contactos_tel   on public.crm_contactos(telefono);
create index if not exists idx_crm_contactos_seg   on public.crm_contactos(segmento, etapa_embudo);

alter table public.crm_contactos enable row level security;

commit;

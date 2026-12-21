-- ============================================================================
-- MIGRACIÓN 0008 — Campañas, Contenido y diseño de Inbox (Brotes CRM) — Bloque E
-- ============================================================================
-- Modela el embudo  campaña → anuncio → contenido → contacto → pedido → pago →
-- conversión, como tablas crm_* NUEVAS (no sobre mkt_*, que es el módulo de
-- email de la Central). Estructura LISTA para recibir Meta/Google/YouTube Ads,
-- GA, orgánico, embajadores y WhatsApp — SIN conectar cuentas ni ejecutar nada.
--
-- crm_conversaciones es SOLO DISEÑO para el futuro Brotes Inbox (desacoplado de
-- lib/whatsapp). En este MVP la sección Conversaciones va "pendiente de
-- habilitación": la tabla existe pero no se puebla ni se muestra con datos.
-- Aditiva, idempotente. NO aplicada a producción. CERO código WhatsApp.
-- ============================================================================

begin;

-- Campañas publicitarias del acuerdo (distintas de mkt_campanas = email Central)
create table if not exists public.crm_campanas (
  id            uuid primary key default gen_random_uuid(),
  acuerdo_id    uuid references public.crm_acuerdos(id) on delete set null,
  nombre        text not null,
  plataforma    text not null default 'meta',  -- meta|google|youtube|organico|embajador|whatsapp
  objetivo      text,
  estado        text not null default 'borrador', -- borrador|activa|pausada|finalizada
  utm_campaign  text,
  presupuesto   numeric(14,2) not null default 0,  -- aprobado (no ejecutado)
  fecha_inicio  date,
  fecha_fin     date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists idx_crm_campanas_acuerdo on public.crm_campanas(acuerdo_id);

-- Anuncios y piezas de contenido asociados a una campaña
create table if not exists public.crm_contenidos (
  id            uuid primary key default gen_random_uuid(),
  campana_id    uuid references public.crm_campanas(id) on delete cascade,
  tipo          text not null default 'anuncio', -- anuncio|reel|historia|video|post|colaboracion
  titulo        text,
  url           text,
  utm_content   text,
  estado        text not null default 'borrador',
  created_at    timestamptz not null default now()
);
create index if not exists idx_crm_contenidos_campana on public.crm_contenidos(campana_id);

-- DISEÑO del Brotes Inbox (schema preparado, NO se puebla en el MVP).
-- Vincula conversaciones a contacto/campaña/contenido/pedido/conversión.
-- Mantener conversaciones de proveedores/trabajadores/otros departamentos FUERA
-- del alcance del socio mediante `departamento` + filtro en el endpoint.
create table if not exists public.crm_conversaciones (
  id            uuid primary key default gen_random_uuid(),
  canal         text not null default 'whatsapp', -- whatsapp|instagram|email|web
  departamento  text not null default 'comercial', -- comercial|proveedores|interno|soporte
  contacto_id   uuid references public.crm_contactos(id) on delete set null,
  campana_id    uuid references public.crm_campanas(id) on delete set null,
  contenido_id  uuid references public.crm_contenidos(id) on delete set null,
  referral      text,       -- identificador de referral de la plataforma
  ctwa_clid     text,       -- click-to-WhatsApp
  estado        text not null default 'abierta',  -- abierta|en_atencion|cerrada
  bot_pausado   boolean not null default false,    -- atención humana pausa el bot
  dueno_humano  uuid,                              -- quién tomó el control
  pedido_ref    uuid,                              -- pedido asociado (mayorista/minorista)
  es_conversion boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists idx_crm_conv_depto   on public.crm_conversaciones(departamento, estado);
create index if not exists idx_crm_conv_contacto on public.crm_conversaciones(contacto_id);

alter table public.crm_campanas        enable row level security;
alter table public.crm_contenidos      enable row level security;
alter table public.crm_conversaciones  enable row level security;

commit;

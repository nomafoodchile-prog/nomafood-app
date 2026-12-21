-- ════════════════════════════════════════════════════════════════════════
--  Brotes CRM — STUBS de tablas núcleo SOLO para la BD de PRUEBA local.
--
--  ⚠️  NO APLICAR A PRODUCCIÓN.  En producción estas tablas YA EXISTEN con su
--  esquema real (products, minorista_pedidos, mayorista_pedidos, etc.) y no
--  están versionadas en este repo (deuda técnica TD-3). Este archivo recrea el
--  MÍNIMO de columnas que los read-models del socio consultan, para poder
--  levantar una BD aislada y verificar el candado + el motor 70/30 end-to-end
--  sin tocar datos reales ni PII de clientes.
--
--  Orden de aplicación en la BD de prueba:
--    1) supabase/test/01_core_stub.sql        (este archivo)
--    2) supabase/migrations/0003..0008        (rol SocioBrotes + tablas crm_*)
--    3) supabase/test/02_seed_prueba.sql      (datos ficticios)
-- ════════════════════════════════════════════════════════════════════════

create extension if not exists "pgcrypto";

-- profiles: el guard lee role por id de usuario.
create table if not exists public.profiles (
  id   uuid primary key default gen_random_uuid(),
  role text
);

-- products: marca + costo para COGS estimado y filtro de marca mayorista.
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  marca       text,
  costo_total numeric default 0
);

-- mayoristas: ficha de identidad (para deduplicar clientes).
create table if not exists public.mayoristas (
  id       uuid primary key default gen_random_uuid(),
  nombre   text,
  email    text,
  rut      text,
  telefono text
);

-- access_requests: origen por mayorista (atribución por canal del socio).
create table if not exists public.access_requests (
  id           uuid primary key default gen_random_uuid(),
  mayorista_id uuid references public.mayoristas(id) on delete set null,
  origen       text
);

-- mayorista_pedidos: cabecera de pedidos mayoristas.
create table if not exists public.mayorista_pedidos (
  id            uuid primary key default gen_random_uuid(),
  numero_pedido text,
  estado        text,
  mp_status     text,
  total         numeric default 0,
  created_at    timestamptz default now(),
  mayorista_id  uuid references public.mayoristas(id) on delete set null
);

-- mayorista_pedido_items: líneas (producto + cantidad) para marca y COGS.
create table if not exists public.mayorista_pedido_items (
  id                 uuid primary key default gen_random_uuid(),
  mayorista_pedido_id uuid references public.mayorista_pedidos(id) on delete cascade,
  producto_id        uuid references public.products(id) on delete set null,
  cantidad           numeric default 0
);

-- minorista_pedidos: pedidos retail (WooCommerce) con marca directa.
create table if not exists public.minorista_pedidos (
  id               uuid primary key default gen_random_uuid(),
  numero           text,
  estado           text,
  total            numeric default 0,
  created_at       timestamptz default now(),
  cliente_nombre   text,
  cliente_email    text,
  cliente_telefono text,
  marca            text
);

-- ============================================================================
-- Solo Brotes: OCULTAR (no borrar) lo de NOMMA FOOD y Aldea Vegetal.
-- Decisión de la dueña, 2026-12-17: "Ocultar y guardar".
--
-- Qué hace (todo reversible con 0001_revertir.sql):
--   1. Clientes mayoristas NOMMA  -> activo = false (no pueden entrar al portal).
--      NO toca los locales de Brotes Asian Street (tienen organizacion_id / es_sucursal),
--      aunque en la base figuren con marca NOMMA.
--   2. Productos terminados NOMMA / Aldea -> visible_catalogo = false (fuera de catálogos).
--      Además activo = false SOLO si ningún local, receta ni stock de locales los usa.
--   3. Materias primas: NO se tocan (las recetas las usan).
-- Qué NO hace: no borra filas, no toca pedidos, facturas, pagos ni historial,
-- no apaga el interruptor 'pedidos_habilitados' (lo usan los locales).
-- Cada valor anterior queda guardado en solo_brotes_respaldo.
-- Repetible: correrlo dos veces no cambia nada más.
-- ============================================================================
begin;

create table if not exists public.solo_brotes_respaldo (
  id bigserial primary key,
  tabla text not null,
  fila_id text not null,
  columna text not null,
  valor_anterior boolean,
  creado_en timestamptz not null default now(),
  unique (tabla, fila_id, columna)
);
alter table public.solo_brotes_respaldo enable row level security;  -- sin políticas: solo service-role

-- 1. Clientes NOMMA (no locales)
with obj as (
  select id from public.mayoristas
  where marca = 'NOMMA FOOD' and organizacion_id is null and coalesce(es_sucursal, false) = false and activo
), r as (
  insert into public.solo_brotes_respaldo (tabla, fila_id, columna, valor_anterior)
  select 'mayoristas', id::text, 'activo', true from obj
  on conflict do nothing
)
update public.mayoristas m set activo = false from obj where m.id = obj.id;

-- 2a. Productos terminados NOMMA / Aldea fuera de catálogos
with obj as (
  select id from public.products
  where marca in ('NOMMA FOOD', 'Aldea Vegetal') and tipo_producto::text <> 'materia_prima'
    and visible_catalogo
    and id not in (select product_id from public.aldea_catalogo where product_id is not null)
), r as (
  insert into public.solo_brotes_respaldo (tabla, fila_id, columna, valor_anterior)
  select 'products', id::text, 'visible_catalogo', true from obj
  on conflict do nothing
)
update public.products p set visible_catalogo = false from obj where p.id = obj.id;

-- 2b. Desactivar solo los que nadie usa
with obj as (
  select id from public.products p
  where marca in ('NOMMA FOOD', 'Aldea Vegetal') and tipo_producto::text <> 'materia_prima' and activo
    and id not in (select product_id from public.aldea_catalogo where product_id is not null)
    and id not in (select product_id from public.aldea_stock where product_id is not null)
    and id not in (select producto_id from public.receta_ingredientes where producto_id is not null)
    and id not in (select product_id from public.recetas where product_id is not null)
), r as (
  insert into public.solo_brotes_respaldo (tabla, fila_id, columna, valor_anterior)
  select 'products', id::text, 'activo', true from obj
  on conflict do nothing
)
update public.products p set activo = false from obj where p.id = obj.id;

commit;

-- Comprobación (solo lectura):
-- select tabla, columna, count(*) from public.solo_brotes_respaldo group by 1,2;

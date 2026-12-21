-- ============================================================================
-- COSTOS Y MÁRGENES DE products: fuera del alcance del navegador
-- ============================================================================
-- Antes: cualquier usuario con sesión (mayorista, chofer, operario, picker)
-- podía leer las columnas de costo y margen directo desde Supabase.
-- Después: anon y authenticated leen todas las columnas de products MENOS las
-- de costo/margen. La Central las lee por GET /api/central/productos, que usa
-- service_role y exige rol interno.
--
-- ⚠️ ORDEN: desplegar PRIMERO el código y aplicar esto DESPUÉS. Con el código
--    anterior la ficha de Productos hace select('*') y saldría vacía.
-- ⚠️ Un permiso por columna NO cubre columnas futuras: tras agregar una columna
--    a products hay que volver a correr este archivo (es idempotente).
--
-- No cambia datos, columnas, políticas RLS ni permisos de escritura.
-- Reversa: 9999_rollback.sql
-- ============================================================================

begin;

do $$
declare
  c_patron constant text := '(cost|margen)';  -- costo_envase, costo_mano_obra, costo_receta, costo_total, margen_bruto
  v_visibles text;
  v_expuestas text;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum) into v_visibles
  from pg_attribute
  where attrelid = 'public.products'::regclass and attnum > 0 and not attisdropped
    and attname !~* c_patron;

  -- Quitar el permiso de tabla también quita los permisos de lectura por columna.
  revoke select on public.products from public, anon, authenticated;
  execute format('grant select (%s) on public.products to anon, authenticated', v_visibles);
  grant select on public.products to service_role;

  -- Si algo quedó expuesto se cancela todo (la transacción se revierte).
  select string_agg(r.rol || '.' || a.attname, ', ') into v_expuestas
  from pg_attribute a cross join (values ('anon'), ('authenticated')) r(rol)
  where a.attrelid = 'public.products'::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname ~* c_patron
    and has_column_privilege(r.rol, 'public.products', a.attname, 'select');
  if v_expuestas is not null then
    raise exception 'Costos todavía expuestos: %', v_expuestas;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';

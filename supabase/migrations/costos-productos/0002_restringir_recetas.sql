-- ============================================================================
-- RECETAS: costos fuera del navegador y fórmulas solo para quien produce
-- ============================================================================
-- Antes: cualquier usuario con sesión (también mayorista y chofer) podía leer
-- recetas, ingredientes, cantidades, pasos y los costos de las aprobadas.
-- Después:
--   · Filas: solo roles internos y Operario (puede_ver_recetas()).
--   · Columnas de costo: nadie desde el navegador; la Central las lee por
--     GET /api/central/recetas, que exige rol interno.
-- Las filas se cierran además de los costos porque cantidad × precio del
-- insumo permite recalcular el costo.
--
-- ⚠️ ORDEN: desplegar PRIMERO el código y aplicar esto DESPUÉS.
-- ⚠️ Tras agregar columnas a estas tablas hay que volver a correr el archivo.
-- No cambia datos ni permisos de escritura. Idempotente.
-- Reversa: 9998_rollback_recetas.sql
-- ============================================================================

begin;

create or replace function public.puede_ver_recetas() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role::text in ('SuperAdmin','Administracion','Gerencia','EncargadoProduccion','Armado','Operario')
  );
$$;
revoke execute on function public.puede_ver_recetas() from public;
grant execute on function public.puede_ver_recetas() to anon, authenticated, service_role;

-- Mismos nombres que creó portal-operario-oc.sql
drop policy if exists recetas_read_op on public.recetas;
create policy recetas_read_op on public.recetas for select using (public.puede_ver_recetas());
drop policy if exists recetaver_read_op on public.receta_versiones;
create policy recetaver_read_op on public.receta_versiones for select using (public.puede_ver_recetas() and estado = 'aprobada');
drop policy if exists recetapasos_read_op on public.receta_pasos;
create policy recetapasos_read_op on public.receta_pasos for select using (public.puede_ver_recetas());
drop policy if exists recetaing_read_op on public.receta_ingredientes;
create policy recetaing_read_op on public.receta_ingredientes for select using (public.puede_ver_recetas());

do $$
declare
  c_patron constant text := '(cost|margen)';
  t text;
  v text;
begin
  foreach t in array array['receta_versiones','receta_ingredientes'] loop
    select string_agg(quote_ident(attname), ', ' order by attnum) into v
    from pg_attribute
    where attrelid = ('public.' || t)::regclass and attnum > 0 and not attisdropped and attname !~* c_patron;
    execute format('revoke select on public.%I from public, anon, authenticated', t);
    execute format('grant select (%s) on public.%I to anon, authenticated', v, t);
    execute format('grant select on public.%I to service_role', t);

    select string_agg(r.rol || '.' || t || '.' || a.attname, ', ') into v
    from pg_attribute a cross join (values ('anon'), ('authenticated')) r(rol)
    where a.attrelid = ('public.' || t)::regclass and a.attnum > 0 and not a.attisdropped
      and a.attname ~* c_patron and has_column_privilege(r.rol, a.attrelid, a.attnum, 'select');
    if v is not null then raise exception 'Costos todavía expuestos: %', v; end if;
  end loop;

  -- Las políticas se suman: una extra desconocida volvería a abrir las filas.
  select string_agg(tablename || '.' || policyname, ', ') into v
  from pg_policies
  where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
    and tablename in ('recetas','receta_versiones','receta_pasos','receta_ingredientes')
    and policyname not in ('recetas_read_op','recetaver_read_op','recetapasos_read_op','recetaing_read_op',
                           'recetas_admin','receta_versiones_admin','receta_pasos_admin','receta_ingredientes_admin');
  if v is not null then raise exception 'Hay políticas de lectura no previstas, revisar antes de seguir: %', v; end if;

  select string_agg(c.relname, ', ') into v
  from pg_class c
  where c.oid in ('public.recetas'::regclass, 'public.receta_versiones'::regclass, 'public.receta_pasos'::regclass, 'public.receta_ingredientes'::regclass)
    and not c.relrowsecurity;
  if v is not null then raise exception 'RLS apagada en: %', v; end if;
end $$;

commit;

notify pgrst, 'reload schema';

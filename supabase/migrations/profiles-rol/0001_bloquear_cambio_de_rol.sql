-- ============================================================================
-- PROFILES: nadie puede cambiar su propio rol
-- ============================================================================
-- Antes: la política profiles_self_upd + el permiso UPDATE dejaban que cualquier
-- usuario con sesión escribiera su propia fila, incluida la columna role.
-- Después: anon y authenticated solo leen profiles (cada uno lo suyo; admin todo,
-- como hoy). Crear y editar usuarios sigue igual: lo hace el servidor con
-- service_role, o funciones security definer como handle_new_user.
--
-- No necesita desplegar código. No cambia datos: los roles actuales quedan como
-- están, por eso hay que revisarlos aparte (ver README).
-- Idempotente. Reversa: 9999_rollback.sql
-- ============================================================================

begin;

-- Quitar el permiso de tabla también quita los permisos por columna.
revoke insert, update, delete, truncate on public.profiles from public, anon, authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- Segunda barrera: si un GRANT futuro devolviera el permiso, sin política no hay escritura.
drop policy if exists profiles_self_upd    on public.profiles;  -- la vigente en producción
drop policy if exists profiles_update_self on public.profiles;  -- nombres de rls-policies.sql
drop policy if exists profiles_insert_self on public.profiles;

do $$
declare v text;
begin
  if not (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass) then
    raise exception 'RLS apagada en profiles';
  end if;
  select string_agg(r || ' ' || p, ', ') into v
  from unnest(array['anon','authenticated']) r, unnest(array['insert','update']) p
  where has_any_column_privilege(r, 'public.profiles', p) or has_table_privilege(r, 'public.profiles', 'delete');
  if v is not null then raise exception 'Todavía se puede escribir en profiles: %', v; end if;
end $$;

commit;

notify pgrst, 'reload schema';

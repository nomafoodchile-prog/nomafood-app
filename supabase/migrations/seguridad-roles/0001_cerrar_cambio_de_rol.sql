-- SEGURIDAD · Nadie puede cambiar su propio rol desde el navegador. APLICADA en producción el 2026-12-16 con autorización de Naty.
-- Hoy la regla profiles_self_upd deja editar la fila propia, incluida la columna role.
-- Todas las escrituras legítimas pasan por el servidor (service_role), que no se toca.
-- No borra ni modifica datos. Reversa: 9999_rollback.sql
begin;
revoke insert, update, delete, truncate on public.profiles from public, anon, authenticated;
do $$ declare c text; begin   -- permisos dados columna por columna, si los hubiera
  for c in select attname from pg_attribute where attrelid='public.profiles'::regclass and attnum>0 and not attisdropped loop
    execute format('revoke insert (%1$I), update (%1$I) on public.profiles from public, anon, authenticated', c); end loop;
  if has_any_column_privilege('authenticated','public.profiles','insert') or has_any_column_privilege('authenticated','public.profiles','update')
     or has_any_column_privilege('anon','public.profiles','insert') or has_any_column_privilege('anon','public.profiles','update')
     or not has_table_privilege('service_role','public.profiles','insert') or not has_table_privilege('service_role','public.profiles','update')
     or not has_table_privilege('authenticated','public.profiles','select')
  then raise exception 'Verificación fallida: no se aplicó ningún cambio'; end if;
end $$;
commit;

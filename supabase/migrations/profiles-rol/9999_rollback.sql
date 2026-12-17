-- REVERSA de 0001_bloquear_cambio_de_rol.sql. REABRE el riesgo: cualquier usuario
-- con sesión vuelve a poder cambiar su propio rol. Solo como último recurso.
begin;
grant insert, update, delete, truncate on public.profiles to anon, authenticated;
drop policy if exists profiles_self_upd on public.profiles;
create policy profiles_self_upd on public.profiles for update using (id = auth.uid() or public.is_super_admin());
commit;
notify pgrst, 'reload schema';

-- REVERSA de 0002_restringir_recetas.sql: vuelve a las políticas de
-- portal-operario-oc.sql y a la lectura de tabla completa. Expone otra vez
-- recetas y costos a cualquier usuario con sesión. Si también se revierte el
-- código, correr esto ANTES.
begin;
drop policy if exists recetas_read_op on public.recetas;
create policy recetas_read_op on public.recetas for select using (auth.role() = 'authenticated');
drop policy if exists recetaver_read_op on public.receta_versiones;
create policy recetaver_read_op on public.receta_versiones for select using (auth.role() = 'authenticated' and estado = 'aprobada');
drop policy if exists recetapasos_read_op on public.receta_pasos;
create policy recetapasos_read_op on public.receta_pasos for select using (auth.role() = 'authenticated');
drop policy if exists recetaing_read_op on public.receta_ingredientes;
create policy recetaing_read_op on public.receta_ingredientes for select using (auth.role() = 'authenticated');
grant select on public.receta_versiones, public.receta_ingredientes to anon, authenticated;
drop function if exists public.puede_ver_recetas();
commit;
notify pgrst, 'reload schema';

-- REVERSA de 0001_restringir_costos.sql: devuelve la lectura de TODA la tabla
-- products a anon y authenticated, como estaba antes (RLS sigue activa).
-- Vuelve a exponer costos y márgenes a cualquier usuario con sesión: usar solo
-- si una pantalla se rompe. Si además se revierte el código, correr esto ANTES.
begin;
grant select on public.products to anon, authenticated;
commit;
notify pgrst, 'reload schema';

-- PORTAL DE VENTAS · REVERSA. Quita solo objetos ven_*. No toca tablas previas.
-- ⚠️ Borra la historia comercial registrada: exportar ven_* antes de correrla.
-- core_tenant NO se borra (la comparte la fundación de Brotes Asian Street).
-- El bucket ven-evidencias se vacía y elimina a mano desde Supabase Storage.
begin;
do $$ declare r record; x text; fs text[]; begin
  select array_agg(p.oid::regprocedure::text) into fs from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'ven\_%' and p.proname not like 'ven\_norm%';
  foreach x in array coalesce(fs,'{}') loop execute 'drop function if exists '||x||' cascade'; end loop;
  execute 'drop view if exists public.ven_compras_v, public.ven_ficha_v cascade';
  for r in select tablename t from pg_tables where schemaname='public' and tablename like 'ven\_%' loop
    execute format('drop table if exists public.%I cascade', r.t); end loop;
end $$;
drop function if exists public.ven_norm(text), public.ven_norm_rut(text), public.ven_norm_fono(text);
commit;

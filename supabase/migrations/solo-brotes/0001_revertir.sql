-- Revierte 0001_ocultar_nomma_aldea.sql: devuelve cada valor guardado y vacía el respaldo.
begin;
update public.mayoristas m set activo = r.valor_anterior
  from public.solo_brotes_respaldo r where r.tabla = 'mayoristas' and r.columna = 'activo' and m.id::text = r.fila_id;
update public.products p set activo = r.valor_anterior
  from public.solo_brotes_respaldo r where r.tabla = 'products' and r.columna = 'activo' and p.id::text = r.fila_id;
update public.products p set visible_catalogo = r.valor_anterior
  from public.solo_brotes_respaldo r where r.tabla = 'products' and r.columna = 'visible_catalogo' and p.id::text = r.fila_id;
delete from public.solo_brotes_respaldo;
commit;

-- Quita la automatización de pedidos. No cambia pedidos, asignaciones ni stock ya hechos.
-- El registro pedido_automatizacion_log se conserva (historial).
-- Para solo PAUSAR sin quitar nada: update app_config set valor='false' where clave='automatizacion_pedidos';
begin;
drop trigger if exists tr_auto_pedidos_asignar on public.mayorista_pedidos;
drop trigger if exists tr_auto_pedidos_despues on public.mayorista_pedidos;
drop function if exists public.auto_pedidos_asignar();
drop function if exists public.auto_pedidos_despues();
drop function if exists public.auto_pedidos_activa();
delete from public.app_config where clave = 'automatizacion_pedidos';
commit;

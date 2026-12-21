-- ============================================================================
-- Automatización del camino del pedido mayorista (2026-12-17, pedido de la dueña).
--
--   1. Pedido PAGADO (Mercado Pago, transferencia confirmada o a mano)
--        -> se asigna solo al picker activo con menos pedidos abiertos
--           (mismo efecto que el botón "Asignar picker" de la Central).
--        -> se descuenta el stock de cada producto (products.stock_actual).
--           Los productos "contra pedido" no se descuentan (se fabrican a pedido).
--   2. Pedido ARMADO por el picker
--        -> se asigna solo al chofer activo con menos entregas abiertas;
--           aparece al instante en su Portal Chofer.
--   3. Pedido pagado que luego se CANCELA -> el stock vuelve.
--
-- Nunca pisa una asignación hecha a mano. Pedidos antiguos no se tocan
-- (solo actúa cuando el estado CAMBIA desde ahora).
-- Choferes con nombre de prueba/test/demo quedan fuera del reparto.
-- Interruptor: app_config clave 'automatizacion_pedidos' = 'true' | 'false'.
-- Todo queda anotado en pedido_automatizacion_log.
-- Revertir: 0001_revertir.sql (quita la automatización; no toca pedidos ni stock).
-- ============================================================================
begin;

create table if not exists public.pedido_automatizacion_log (
  id bigserial primary key,
  pedido_id uuid not null,
  accion text not null,          -- picker_asignado | chofer_asignado | stock_descontado | stock_devuelto | sin_picker | sin_chofer
  detalle jsonb,
  creado_en timestamptz not null default now()
);
create index if not exists pedido_automatizacion_log_pedido on public.pedido_automatizacion_log (pedido_id);
alter table public.pedido_automatizacion_log enable row level security;  -- solo service-role / funciones

insert into public.app_config (clave, valor)
select 'automatizacion_pedidos', 'true'
where not exists (select 1 from public.app_config where clave = 'automatizacion_pedidos');

create or replace function public.auto_pedidos_activa() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select lower(valor) = 'true' from public.app_config where clave = 'automatizacion_pedidos'), false)
$$;

-- Antes de guardar: asignar picker / chofer en la misma fila
create or replace function public.auto_pedidos_asignar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.auto_pedidos_activa() then return new; end if;

  -- 1. Pagado -> picker
  if new.estado = 'pagado'
     and (tg_op = 'INSERT' or old.estado is distinct from 'pagado')
     and new.picker_id is null and new.estado_armado = 'sin_asignar' then
    select p.id into v_id
      from public.profiles p
     where p.role::text = 'Armado' and coalesce(p.activo, true)
     order by (select count(*) from public.mayorista_pedidos m
                where m.picker_id = p.id and m.estado_armado in ('asignado', 'en_armado')), p.id
     limit 1;
    if v_id is not null then
      new.picker_id := v_id; new.estado_armado := 'asignado';
    end if;
  end if;

  -- 2. Armado -> chofer
  if tg_op = 'UPDATE' and new.estado_armado = 'armado' and old.estado_armado is distinct from 'armado'
     and new.chofer_id is null and new.estado <> 'cancelado' then
    select d.id into v_id
      from public.drivers d
     where coalesce(d.activo, true) and d.profile_id is not null
       and d.nombre !~* '(prueba|test|demo)'
     order by (select count(*) from public.mayorista_pedidos m
                where m.chofer_id = d.id and m.estado_entrega::text in ('pendiente', 'cargado', 'en_ruta', 'llego_cliente')
                  and m.estado <> 'cancelado'), d.id
     limit 1;
    if v_id is not null then new.chofer_id := v_id; end if;
  end if;
  return new;
end $$;

-- Después de guardar: stock y registro
create or replace function public.auto_pedidos_despues() returns trigger
language plpgsql security definer set search_path = public as $$
declare it record; v_desc boolean; v_dev boolean;
begin
  if not public.auto_pedidos_activa() then return null; end if;

  if new.picker_id is not null and (tg_op = 'INSERT' or old.picker_id is null) and new.estado_armado = 'asignado'
     and new.estado = 'pagado' then
    insert into public.pedido_automatizacion_log (pedido_id, accion, detalle)
    values (new.id, 'picker_asignado', jsonb_build_object('picker_id', new.picker_id));
  elsif new.estado = 'pagado' and (tg_op = 'INSERT' or old.estado is distinct from 'pagado') and new.picker_id is null then
    insert into public.pedido_automatizacion_log (pedido_id, accion) values (new.id, 'sin_picker');
  end if;

  if tg_op = 'UPDATE' and new.estado_armado = 'armado' and old.estado_armado is distinct from 'armado' then
    if new.chofer_id is not null and old.chofer_id is null then
      insert into public.pedido_automatizacion_log (pedido_id, accion, detalle)
      values (new.id, 'chofer_asignado', jsonb_build_object('chofer_id', new.chofer_id));
    elsif new.chofer_id is null then
      insert into public.pedido_automatizacion_log (pedido_id, accion) values (new.id, 'sin_chofer');
    end if;
  end if;

  select exists (select 1 from public.pedido_automatizacion_log where pedido_id = new.id and accion = 'stock_descontado'),
         exists (select 1 from public.pedido_automatizacion_log where pedido_id = new.id and accion = 'stock_devuelto')
    into v_desc, v_dev;

  -- Descontar stock al pagar (una sola vez por pedido)
  if new.estado = 'pagado' and (tg_op = 'INSERT' or old.estado is distinct from 'pagado') and not v_desc then
    for it in
      select i.producto_id, sum(i.cantidad) cant, pr.stock_actual
        from public.mayorista_pedido_items i join public.products pr on pr.id = i.producto_id
       where i.pedido_id = new.id and coalesce(pr.modalidad_produccion, 'stock') <> 'contra_pedido'
       group by i.producto_id, pr.stock_actual
    loop
      update public.products set stock_actual = greatest(stock_actual - it.cant, 0) where id = it.producto_id;
      insert into public.pedido_automatizacion_log (pedido_id, accion, detalle)
      values (new.id, 'stock_descontado', jsonb_build_object('producto_id', it.producto_id, 'cantidad', it.cant,
              'antes', it.stock_actual, 'despues', greatest(it.stock_actual - it.cant, 0),
              'faltaron', greatest(it.cant - it.stock_actual, 0)));
    end loop;
  end if;

  -- Devolver stock si un pedido pagado se cancela
  if tg_op = 'UPDATE' and new.estado = 'cancelado' and old.estado is distinct from 'cancelado' and v_desc and not v_dev then
    for it in
      select (l.detalle->>'producto_id')::uuid pid,
             sum((l.detalle->>'cantidad')::numeric - (l.detalle->>'faltaron')::numeric) cant
        from public.pedido_automatizacion_log l
       where l.pedido_id = new.id and l.accion = 'stock_descontado'
       group by 1
    loop
      update public.products set stock_actual = stock_actual + it.cant where id = it.pid;
      insert into public.pedido_automatizacion_log (pedido_id, accion, detalle)
      values (new.id, 'stock_devuelto', jsonb_build_object('producto_id', it.pid, 'cantidad', it.cant));
    end loop;
  end if;
  return null;
end $$;

drop trigger if exists tr_auto_pedidos_asignar on public.mayorista_pedidos;
create trigger tr_auto_pedidos_asignar before insert or update on public.mayorista_pedidos
  for each row execute function public.auto_pedidos_asignar();
drop trigger if exists tr_auto_pedidos_despues on public.mayorista_pedidos;
create trigger tr_auto_pedidos_despues after insert or update on public.mayorista_pedidos
  for each row execute function public.auto_pedidos_despues();

revoke all on function public.auto_pedidos_asignar() from public, anon, authenticated;
revoke all on function public.auto_pedidos_despues() from public, anon, authenticated;

commit;

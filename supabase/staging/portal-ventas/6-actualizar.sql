-- GENERADO por generar.mjs. No editar a mano.
-- Pone al día el ENSAYO ya instalado. No borra nada y se puede repetir.
begin;
do $$ begin if to_regclass('public.ensayo_ventas') is null then raise exception 'ALTO: este proyecto no es el de ensayo'; end if; end $$;
create or replace view public.ven_ficha_v as
select c.*, m.id as may_id, m.descuento_pct as may_descuento,
  coalesce(m.rut, c.rut) as rut_ef, coalesce(m.empresa, c.razon_social) as razon_ef,
  coalesce(m.direccion, c.direccion) as direccion_ef, coalesce(m.email, c.email) as email_ef,
  case when m.id is not null and m.activo then 'aprobado'
       when m.id is not null then 'suspendido'
       when ar.id is not null and ar.estado::text <> 'rechazado' then 'pendiente_aprobacion'
       else 'registro_incompleto' end as estado_admin,
  ar.estado::text as solicitud_estado,
  z.nombre as zona, v.nombre as vendedor, cat.nombre as categoria,
  k.n as n_pedidos, k.ultimo as ultimo_pedido, k.mes as compra_mes,
  u.f1, u.f2, u.f3, d.dias,
  case when k.n > 0 then 'convertido' else c.oportunidad end as oportunidad_ef,
  case when k.n = 0 then 'sin_compra'
       when d.dias > u.f3 then 'inactivo' when d.dias > u.f2 then 'en_riesgo'
       when d.dias > u.f1 then 'requiere_seguimiento'
       when k.previo is not null and ven__fecha(k.ultimo) - ven__fecha(k.previo) > u.fr3 then 'recuperado'
       else 'activo' end as actividad,
  -- Ritmo real: días típicos entre sus últimas compras (las columnas nuevas van al final)
  w.ritmo as ritmo_dias,
  case when k.n = 0 then 'sin_compra' when w.ritmo is null then 'una_compra' when w.ritmo <= 10 then 'semanal'
       when w.ritmo <= 20 then 'quincenal' when w.ritmo <= 45 then 'mensual' else 'espaciada' end as recompra,
  u.fr3, (c.frecuencia_dias is null and r.base is not null) as alerta_por_ritmo
from public.ven_clientes c
join public.ven_config g on g.tenant_id = c.tenant_id
join public.ven_zonas z on z.id = c.zona_id
left join public.ven_miembros v on v.id = c.vendedor_id
left join public.ven_categorias cat on cat.id = c.categoria_id
left join public.access_requests ar on ar.id = c.request_id
-- El cliente aprobado se reconoce solo: la Central llena access_requests.mayorista_id
left join public.mayoristas m on m.id = coalesce(c.mayorista_id, ar.mayorista_id) and m.marca = g.marca
left join lateral (
  select count(*) n, max(p.created_at) ultimo, (array_agg(p.created_at order by p.created_at desc))[2] previo,
         coalesce(sum(coalesce(nullif(p.neto,0), p.total)) filter (where
           date_trunc('month', ven__fecha(p.created_at)) = date_trunc('month', ven__fecha(now()))),0) mes
  from public.mayorista_pedidos p where p.mayorista_id = m.id and public.ven__valido(p.estado)) k on true
-- Intervalo típico entre sus últimos 6 días con compra (mediana baja): un atraso aislado no lo cambia
left join lateral (
  select percentile_disc(0.5) within group (order by x.f - x.ant) ritmo, count(*) n from (
    select y.f, lag(y.f) over (order by y.f) ant from (
      select distinct ven__fecha(p.created_at) f from public.mayorista_pedidos p
      where p.mayorista_id = m.id and public.ven__valido(p.estado) order by 1 desc limit 6) y) x) w on true
cross join lateral (select coalesce(c.frecuencia_dias, cat.frecuencia_dias) fr) q
-- Con 3 o más días de compra el ritmo ya es conocido (mínimo 7 días, para no alertar por un día suelto)
cross join lateral (select case when w.n >= 3 then greatest(w.ritmo, 7) end base) r
-- Orden: plazo anotado a mano > ritmo real (con holgura) > tipo de negocio > regla general
cross join lateral (select
  case when c.frecuencia_dias is null and r.base is not null then r.base + greatest(3, ceil(r.base*0.2)::int) else coalesce(q.fr, g.dias_seguimiento) end f1,
  case when c.frecuencia_dias is null and r.base is not null then r.base*2 else coalesce(q.fr*2, g.dias_riesgo) end f2,
  case when c.frecuencia_dias is null and r.base is not null then r.base*3 else coalesce(q.fr*3, g.dias_inactivo) end f3,
  -- Recuperado cuenta para metas: un ritmo corto no puede volverlo más fácil de lograr
  case when c.frecuencia_dias is null and r.base is not null then greatest(r.base*3, coalesce(cat.frecuencia_dias*3, g.dias_inactivo)) else coalesce(q.fr*3, g.dias_inactivo) end fr3) u
cross join lateral (select ven__fecha(now()) - ven__fecha(k.ultimo) dias) d;
create or replace view public.ven_compras_v as
select f.tenant_id, f.id as cliente_id, f.vendedor_id, f.zona_id, f.categoria, f.comuna, f.region, f.fr3 as f3, p.id as pedido_id,
  ven__fecha(p.created_at) as fecha, coalesce(nullif(p.neto,0), p.total) as neto,
  row_number() over w as orden, ven__fecha(p.created_at) - ven__fecha(lag(p.created_at) over w) as brecha
from public.ven_ficha_v f join public.mayorista_pedidos p on p.mayorista_id = f.may_id and public.ven__valido(p.estado)
window w as (partition by f.id order by p.created_at);
create or replace function public.ven__condiciones(p_tenant uuid, p_vendedor uuid)
returns table(cliente_id uuid, tipo text, clave text, prioridad int, titulo text, detalle text, ref_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  with f as (select x.*, g.dias_sin_actividad, g.plazo_cotizacion, g.plazo_muestras
      from ven_ficha_v x join ven_config g using (tenant_id)
      where x.tenant_id = p_tenant and (p_vendedor is null or x.vendedor_id = p_vendedor)),
  ult as (select a.cliente_id, max(a.finalizada_at) fin,
        bool_or(a.estado in ('programada','en_curso') and a.programada_para > now()) futura
      from ven_actividades a where a.tenant_id = p_tenant group by 1)
  -- Clientes que ya compraron y dejaron de hacerlo
  select f.id, 'sin_comprar', 'inact:'||f.id||':'||f.actividad||':'||ven__fecha(f.ultimo_pedido),
    case f.actividad when 'requiere_seguimiento' then 2 else 1 end,
    case f.actividad when 'requiere_seguimiento' then 'Requiere seguimiento' when 'en_riesgo' then 'Cliente en riesgo' else 'Cliente crítico' end,
    f.dias||' días sin comprar'||case when f.alerta_por_ritmo then '. Suele comprar '||case when f.ritmo_dias = 1 then 'a diario' else 'cada '||f.ritmo_dias||' días' end else '' end, null::uuid
  from f where f.actividad in ('requiere_seguimiento','en_riesgo','inactivo')
  union all -- Prospectos: flujo propio, nunca se tratan como cliente perdido
  select f.id, 'oportunidad_sin_actividad', 'oport:'||f.id||':'||ven__fecha(coalesce(u.fin, f.created_at)), 3,
    'Oportunidad sin actividad', 'Sin gestión desde el '||to_char(ven__fecha(coalesce(u.fin, f.created_at)),'DD-MM'), null
  from f left join ult u on u.cliente_id = f.id
  where f.n_pedidos = 0 and f.oportunidad <> 'descartada' and not coalesce(u.futura,false)
    and coalesce(u.fin, f.created_at) < now() - make_interval(days => f.dias_sin_actividad)
  union all -- Agenda vencida
  select f.id, case a.tipo when 'visita_2' then 'segunda_visita_pendiente' when 'visita_3' then 'tercera_visita_pendiente'
      when 'llamada' then 'llamada_pendiente' else 'visita_vencida' end,
    'venc:'||a.id||':'||extract(epoch from a.programada_para)::bigint, 1,
    case a.tipo when 'visita_2' then 'Segunda visita pendiente' when 'visita_3' then 'Tercera visita pendiente'
      when 'llamada' then 'Llamada pendiente' else 'Actividad vencida' end,
    'Estaba programada para el '||to_char(a.programada_para at time zone 'America/Santiago','DD-MM HH24:MI'), a.id
  from f join ven_actividades a on a.cliente_id = f.id
  where a.estado = 'programada' and a.programada_para < now() - interval '1 hour'
  union all -- Próximas 24 horas
  select f.id, 'proxima_visita', 'prox:'||a.id||':'||extract(epoch from a.programada_para)::bigint, 3, 'Próxima actividad',
    to_char(a.programada_para at time zone 'America/Santiago','DD-MM HH24:MI'), a.id
  from f join ven_actividades a on a.cliente_id = f.id
  where a.estado = 'programada' and a.programada_para between now() and now() + interval '24 hours'
  union all -- Cotización sin respuesta
  select f.id, 'cotizacion_sin_respuesta', 'cot:'||q.id, 2, 'Cotización sin respuesta', 'Cotización N° '||q.numero, q.id
  from f join ven_cotizaciones q on q.cliente_id = f.id left join ult u on u.cliente_id = f.id
  where q.estado = 'enviada' and coalesce(q.resuelta_at, q.created_at) < now() - make_interval(days => f.plazo_cotizacion)
    and coalesce(u.fin, '-infinity') < coalesce(q.resuelta_at, q.created_at) + make_interval(days => f.plazo_cotizacion)
  union all -- Muestras sin seguimiento
  select f.id, 'muestras_sin_seguimiento', 'mue:'||a.id, 2, 'Muestras sin seguimiento',
    'Entregadas el '||to_char(ven__fecha(a.finalizada_at),'DD-MM'), a.id
  from f join ven_actividades a on a.cliente_id = f.id join ult u on u.cliente_id = f.id
  where a.estado = 'realizada' and cardinality(a.muestras) > 0 and a.finalizada_at = u.fin and not u.futura
    and a.finalizada_at < now() - make_interval(days => f.plazo_muestras)
  union all -- Pedidos: se leen del módulo de logística existente
  select f.id, 'pedido_'||e.s, 'ped:'||p.id||':'||e.s, case e.s when 'incidencia' then 1 when 'entregado' then 4 else 3 end,
    case e.s when 'incidencia' then 'Entrega con incidencia' when 'entregado' then 'Pedido entregado' else 'Pedido despachado' end,
    'Pedido '||p.numero_pedido, p.id
  from f join mayorista_pedidos p on p.mayorista_id = f.may_id
  cross join lateral (select case ven__estado_pedido(p.estado, p.estado_entrega::text)
      when 'en_ruta' then 'despachado' else ven__estado_pedido(p.estado, p.estado_entrega::text) end s) e
  where e.s in ('incidencia','entregado','despachado') and coalesce(p.estado_updated_at, p.created_at) > now() - interval '10 days'
$$;
create or replace function public.ven_buscar(p_q text default '', p_filtros jsonb default '{}', p_limite int default 20, p_desde int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare yo ven_miembros := ven__yo(); q text := ven_norm(left(p_q, 120)); tk text[]; g text := p_filtros->>'grupo';
  lim int := least(greatest(coalesce(p_limite,20),1),50); des int := greatest(coalesce(p_desde,0),0);
  qr text := ven_norm_rut(p_q); qf text := ven_norm_fono(p_q); cli jsonb; nc int; pro jsonb := '[]'; ped jsonb := '[]'; gru jsonb; com jsonb;
begin
  select coalesce(array_agg(t), '{}') into tk from unnest(string_to_array(q, ' ')) t where t <> '';
  with v as (select f.*, f.busqueda||' '||ven_norm(coalesce(f.categoria,'')||' '||coalesce(f.razon_ef,'')||' '||coalesce(f.direccion_ef,'')) as txt
      from ven_ficha_v f where f.tenant_id = yo.tenant_id and ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id)),
  h as (select * from v where
      (p_filtros->>'categoria_id' is null or categoria_id = (p_filtros->>'categoria_id')::uuid or categoria2_id = (p_filtros->>'categoria_id')::uuid)
      and (p_filtros->>'comuna' is null or ven_norm(comuna) = ven_norm(p_filtros->>'comuna'))
      and (p_filtros->>'region' is null or ven_norm(region) = ven_norm(p_filtros->>'region'))
      and (p_filtros->>'actividad' is null or actividad = p_filtros->>'actividad'
        or (p_filtros->>'actividad' = 'atrasado' and actividad in ('requiere_seguimiento','en_riesgo','inactivo'))
        or (p_filtros->>'actividad' = 'por_perder' and actividad in ('en_riesgo','inactivo')))
      and (p_filtros->>'recompra' is null or recompra = p_filtros->>'recompra')
      and (p_filtros->>'oportunidad' is null or oportunidad_ef = p_filtros->>'oportunidad')
      and (p_filtros->>'estado_admin' is null or estado_admin = p_filtros->>'estado_admin')
      and (p_filtros->>'potencial' is null or potencial = p_filtros->>'potencial')
      and (p_filtros->>'vendedor_id' is null or vendedor_id = (p_filtros->>'vendedor_id')::uuid)
      and (p_filtros->>'dias_sin_comprar' is null or dias > (p_filtros->>'dias_sin_comprar')::int)
      and (cardinality(tk) = 0
        or (length(qr) >= 6 and position(qr in coalesce(ven_norm_rut(rut_ef),'')) > 0)
        or (qf is not null and qf in (ven_norm_fono(telefono), ven_norm_fono(whatsapp)))
        or not exists (select 1 from unnest(tk) t where position(t in txt) = 0
                       and (length(t) < 4 or word_similarity(t, txt) < 0.5))))
  select (select count(*) from h), coalesce((select jsonb_agg(to_jsonb(t)) from (
    select id, nombre_comercial, sucursal, comuna, region, categoria, vendedor, telefono, whatsapp, actividad, estado_admin,
      oportunidad_ef as oportunidad, potencial, dias, ultimo_pedido, recompra, ritmo_dias
    from h order by (cardinality(tk) > 0 and position(q in ven_norm(nombre_comercial)) > 0) desc, dias desc nulls last, nombre_comercial
    limit lim offset des) t), '[]'),
    -- Grupos y comunas salen de lo que esta persona ya puede ver, nunca del total de la empresa
    (select jsonb_agg(to_jsonb(t) order by t.n desc, t.nombre) from (select x.clave, min(x.nombre) nombre, count(*) n from (
      select case p_filtros->>'agrupar' when 'comuna' then ven_norm(comuna) when 'actividad' then actividad when 'recompra' then recompra end clave, comuna nombre from h) x
      where x.clave is not null group by 1) t),
    (select jsonb_agg(t.c order by t.c) from (select min(trim(comuna)) c from v group by ven_norm(comuna)) t)
    into nc, cli, gru, com;
  if cardinality(tk) > 0 and (g is null or g = 'productos') then
    select coalesce(jsonb_agg(to_jsonb(t)), '[]') into pro from (
      select p.id, p.nombre, p.sku, p.categoria, p.precio, coalesce(p.foto_oficial_url, p.imagen_url) foto from products p
      join ven_config c on c.tenant_id = yo.tenant_id and c.marca = p.marca
      where p.activo and p.visible_catalogo and p.tipo_producto not in ('materia_prima','envase_insumo','preelaboracion')
        and not exists (select 1 from unnest(tk) k where position(k in ven_norm(p.nombre||' '||coalesce(p.sku,'')||' '||coalesce(p.categoria,''))) = 0
          and (length(k) < 4 or word_similarity(k, ven_norm(p.nombre)) < 0.5))
      order by p.nombre limit lim) t;
  end if;
  if length(q) >= 3 and (g is null or g = 'pedidos') then
    select coalesce(jsonb_agg(to_jsonb(t)), '[]') into ped from (
      select p.id, p.numero_pedido, f.nombre_comercial, p.total, p.created_at, ven__estado_pedido(p.estado, p.estado_entrega::text) estado
      from mayorista_pedidos p join ven_ficha_v f on f.may_id = p.mayorista_id
      where f.tenant_id = yo.tenant_id and ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id) and p.estado <> 'borrador'
        and position(q in ven_norm(p.numero_pedido)) > 0 order by p.created_at desc limit lim) t;
  end if;
  return jsonb_build_object('total_clientes', nc, 'clientes', case when g is null or g = 'clientes' then cli else '[]' end, 'productos', pro, 'pedidos', ped,
    'grupos', coalesce(gru, '[]'), 'comunas', coalesce(com, '[]'));
end $$;
create or replace function public.ven_cliente(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v := ven__cliente(yo, p_id);
begin
  return (to_jsonb(f) - array['busqueda','tenant_id','idem_key','may_id','mayorista_id','request_id','created_by','may_descuento']) || jsonb_build_object(
    'descuento_pct', coalesce(f.may_descuento, 0),
    'proxima_compra', ven__fecha(f.ultimo_pedido) + f.ritmo_dias,
    'matriz', (select nombre_comercial from ven_clientes where id = f.matriz_id),
    'actividades', coalesce((select jsonb_agg(to_jsonb(t)) from (select a.id, a.tipo, a.estado, a.programada_para, a.finalizada_at, a.resultado, a.observaciones, a.objeciones,
        a.ofrecidos, a.interes, a.muestras, a.motivo_cancelacion, m.nombre as vendedor, a.miembro_id = yo.id as mia,
        (select e.id from ven_evidencias e where e.actividad_id = a.id order by e.recibida_at limit 1) as evidencia_id
        from ven_actividades a join ven_miembros m on m.id = a.miembro_id where a.cliente_id = p_id order by a.programada_para desc limit 50) t), '[]'),
    'cotizaciones', coalesce((select jsonb_agg(to_jsonb(t)) from (select id, numero, estado, total, items, descuento_extra_pct, created_at from ven_cotizaciones where cliente_id = p_id order by created_at desc limit 20) t), '[]'),
    'pedidos', coalesce((select jsonb_agg(to_jsonb(t)) from (select p.id, p.numero_pedido, p.total, p.created_at, ven__estado_pedido(p.estado, p.estado_entrega::text) estado
        from mayorista_pedidos p where p.mayorista_id = f.may_id and p.estado <> 'borrador' order by p.created_at desc limit 20) t), '[]'),
    'habituales', coalesce((select jsonb_agg(to_jsonb(t)) from (select i.producto_nombre nombre, count(distinct i.pedido_id) veces, sum(i.cantidad) cantidad
        from mayorista_pedido_items i join mayorista_pedidos p on p.id = i.pedido_id where p.mayorista_id = f.may_id and ven__valido(p.estado)
        group by 1 order by 2 desc, 3 desc limit 6) t), '[]'),
    'proxima', (select to_jsonb(t) from (select id, tipo, programada_para from ven_actividades where cliente_id = p_id and estado = 'programada' order by programada_para limit 1) t));
end $$;
    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000171','Contacto Demo','Sushi Marea Demo','demo71@prueba.local','+56900000071','Brotes Asiáticos','Calle Demo 71','Valparaíso') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000071', t.id, '00000000-0000-4000-8000-000000000171', 'Sushi Marea Demo', 'Contacto Demo', '+56900000071', 'Valparaíso', 'Valparaíso', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Restaurantes asiáticos') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007100','00000000-0000-4000-8000-000000000171','MAY-DEMO-710','entregado','entregado',90000,17100,107100,now()-interval '4 days',now()-interval '3 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007101','00000000-0000-4000-8000-000000000171','MAY-DEMO-711','entregado','entregado',150000,28500,178500,now()-interval '11 days',now()-interval '10 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007102','00000000-0000-4000-8000-000000000171','MAY-DEMO-712','entregado','entregado',90000,17100,107100,now()-interval '18 days',now()-interval '17 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007103','00000000-0000-4000-8000-000000000171','MAY-DEMO-713','entregado','entregado',150000,28500,178500,now()-interval '25 days',now()-interval '24 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007104','00000000-0000-4000-8000-000000000171','MAY-DEMO-714','entregado','entregado',90000,17100,107100,now()-interval '32 days',now()-interval '31 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007105','00000000-0000-4000-8000-000000000171','MAY-DEMO-715','entregado','entregado',150000,28500,178500,now()-interval '39 days',now()-interval '38 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000172','Contacto Demo','Almacén Cerro Demo','demo72@prueba.local','+56900000072','Brotes Asiáticos','Calle Demo 72','Valparaíso') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000072', t.id, '00000000-0000-4000-8000-000000000172', 'Almacén Cerro Demo', 'Contacto Demo', '+56900000072', 'Valparaíso', 'Valparaíso', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Minimarkets') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007200','00000000-0000-4000-8000-000000000172','MAY-DEMO-720','entregado','entregado',90000,17100,107100,now()-interval '8 days',now()-interval '7 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007201','00000000-0000-4000-8000-000000000172','MAY-DEMO-721','entregado','entregado',90000,17100,107100,now()-interval '22 days',now()-interval '21 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007202','00000000-0000-4000-8000-000000000172','MAY-DEMO-722','entregado','entregado',90000,17100,107100,now()-interval '36 days',now()-interval '35 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007203','00000000-0000-4000-8000-000000000172','MAY-DEMO-723','entregado','entregado',90000,17100,107100,now()-interval '50 days',now()-interval '49 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000173','Contacto Demo','Hotel Costa Demo','demo73@prueba.local','+56900000073','Brotes Asiáticos','Calle Demo 73','Concón') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000073', t.id, '00000000-0000-4000-8000-000000000173', 'Hotel Costa Demo', 'Contacto Demo', '+56900000073', 'Valparaíso', 'Concón', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Hoteles') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007300','00000000-0000-4000-8000-000000000173','MAY-DEMO-730','entregado','entregado',150000,28500,178500,now()-interval '25 days',now()-interval '24 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007301','00000000-0000-4000-8000-000000000173','MAY-DEMO-731','entregado','entregado',150000,28500,178500,now()-interval '55 days',now()-interval '54 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007302','00000000-0000-4000-8000-000000000173','MAY-DEMO-732','entregado','entregado',90000,17100,107100,now()-interval '86 days',now()-interval '85 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000174','Contacto Demo','Cafetería Plaza Demo','demo74@prueba.local','+56900000074','Brotes Asiáticos','Calle Demo 74','Quilpué') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000074', t.id, '00000000-0000-4000-8000-000000000174', 'Cafetería Plaza Demo', 'Contacto Demo', '+56900000074', 'Valparaíso', 'Quilpué', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Cafeterías') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007400','00000000-0000-4000-8000-000000000174','MAY-DEMO-740','entregado','entregado',150000,28500,178500,now()-interval '45 days',now()-interval '44 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007401','00000000-0000-4000-8000-000000000174','MAY-DEMO-741','entregado','entregado',90000,17100,107100,now()-interval '52 days',now()-interval '51 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007402','00000000-0000-4000-8000-000000000174','MAY-DEMO-742','entregado','entregado',90000,17100,107100,now()-interval '60 days',now()-interval '59 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000175','Contacto Demo','Bistró Sol Demo','demo75@prueba.local','+56900000075','Brotes Asiáticos','Calle Demo 75','Quilpué') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000075', t.id, '00000000-0000-4000-8000-000000000175', 'Bistró Sol Demo', 'Contacto Demo', '+56900000075', 'Valparaíso', 'Quilpué', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Restaurantes') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;

commit;

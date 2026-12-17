-- GENERADO por generar.mjs. No editar a mano.
-- Personas, clientes y pedidos inventados.
begin;
do $$ begin if to_regclass('public.ensayo_ventas') is null then raise exception 'ALTO: este proyecto no es el de ensayo'; end if; end $$;

    insert into profiles values ('00000000-0000-4000-8000-000000000002','valpo@prueba.local','Vale Valpo','Vendedor'),('00000000-0000-4000-8000-000000000003','stgo@prueba.local','Santi Stgo','Vendedor'),
      ('00000000-0000-4000-8000-000000000004','sup@prueba.local','Susana Supervisora','Vendedor'),('00000000-0000-4000-8000-000000000005','otra@prueba.local','Otra Empresa','Vendedor'),('00000000-0000-4000-8000-000000000006','nadie@prueba.local','Sin Acceso','Operario'),('00000000-0000-4000-8000-000000000007','otro.vend@prueba.local','Vendedor Otra','Vendedor');
    insert into core_tenant(id,slug,nombre) values ('00000000-0000-4000-8000-000000000090','otra','Otra Empresa SpA');
    insert into ven_config(tenant_id,marca) values ('00000000-0000-4000-8000-000000000090','Marca Ajena');
    insert into ven_miembros(id,tenant_id,profile_id,nombre,rol) select x.id::uuid, t.id, x.p::uuid, x.n, x.r from core_tenant t,
      (values ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000002','Vale Valpo','vendedor'),('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000003','Santi Stgo','vendedor'),('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000004','Susana Supervisora','supervisor')) x(id,p,n,r) where t.slug='alma-libre-group';
    insert into ven_miembros(id,tenant_id,profile_id,nombre,rol) values ('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000005','Admin Otra','admin'),('00000000-0000-4000-8000-000000000017','00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000007','Vendedor Otra','vendedor');
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) select '00000000-0000-4000-8000-000000000021', id, 'V Región', array['valparaiso'], '{}' from core_tenant where slug='alma-libre-group';
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) select '00000000-0000-4000-8000-000000000022', id, 'Santiago', array['metropolitana de santiago'], '{}' from core_tenant where slug='alma-libre-group';
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) values ('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000090','Todo',array['valparaiso','metropolitana de santiago'],'{}');
    insert into ven_zona_miembros select tenant_id, z::uuid, m::uuid from core_tenant t join (values ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000012'),('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000013'),('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000014')) x(z,m) on true join ven_zonas q on q.id=x.z::uuid and q.tenant_id=t.id;
    insert into ven_zona_miembros values ('00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000017');
    insert into app_config values ('pedidos_habilitados_brotes','true');
    insert into products(id,nombre,sku,categoria,unidad,precio,stock_actual,marca,costo_total,cantidad_por_unidad_venta,condicion_almacenamiento,descripcion) values
      ('00000000-0000-4000-8000-000000000031','Bao de prueba','T-BAO','Baos','un',12000,500,'Brotes Asiáticos',4000,12,'congelado','Producto ficticio de prueba'),('00000000-0000-4000-8000-000000000032','Mechada vegetal de prueba','T-MEC','Proteínas','kg',15000,80,'Brotes Asiáticos',6000,1,'congelado','Producto ficticio de prueba'),
      ('00000000-0000-4000-8000-000000000033','Gyoza de prueba','T-GYO','Gyozas','un',9000,0,'Brotes Asiáticos',3000,20,'congelado','Producto ficticio de prueba'),('00000000-0000-4000-8000-000000000034','Producto ajeno','X-1','Otros','un',5000,10,'Marca Ajena',1,1,'seco','');
    insert into products(id,nombre,sku,categoria,unidad,precio,stock_actual,marca,tipo_producto) values ('00000000-0000-4000-8000-000000000035','Harina insumo','I-1','Harinas','kg',900,10,'Brotes Asiáticos','materia_prima');
    insert into mayoristas(id,nombre,empresa,email,telefono,rut,marca,descuento_pct,direccion,comuna) values
      ('00000000-0000-4000-8000-000000000041','Ana Demo','Café Demo Viña','ana@prueba.local','+56911112222','76086428-5','Brotes Asiáticos',10,'Calle Demo 1','Viña del Mar'),
      ('00000000-0000-4000-8000-000000000042','Beto Demo','Restaurante Demo Ñuñoa','beto@prueba.local','+56933334444','77777777-7','Brotes Asiáticos',0,'Calle Demo 2','Ñuñoa'),
      ('00000000-0000-4000-8000-000000000043','Cata Demo','Ramen Demo Viña','cata@prueba.local','+56955556666','11111111-1','Brotes Asiáticos',0,'Calle Demo 3','Viña del Mar'),
      ('00000000-0000-4000-8000-000000000044','Ajeno','Cliente Ajeno','x@prueba.local','+56977778888','22222222-2','Marca Ajena',0,'Calle 4','Viña del Mar');
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select x.id::uuid, t.id, x.m::uuid, x.n, 'Contacto Demo', x.f, x.r, x.c, x.z::uuid, x.v::uuid, c.id from core_tenant t, (values
      ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000041','Café Demo Viña','+56911112222','Valparaíso','Viña del Mar','00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000012','Cafeterías'),
      ('00000000-0000-4000-8000-000000000052','00000000-0000-4000-8000-000000000042','Restaurante Demo Ñuñoa','+56933334444','Metropolitana de Santiago','Ñuñoa','00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000013','Restaurantes'),
      ('00000000-0000-4000-8000-000000000053','00000000-0000-4000-8000-000000000043','Ramen Demo Viña','+56955556666','Valparaíso','Viña del Mar','00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000012','Restaurantes asiáticos')) x(id,m,n,f,r,c,z,v,k)
      join ven_categorias c on c.nombre=x.k where t.slug='alma-libre-group' and c.tenant_id=t.id;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,telefono,region,comuna,zona_id,vendedor_id) values ('00000000-0000-4000-8000-000000000054','00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000044','Cliente Ajeno','+56977778888','Valparaíso','Viña del Mar','00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000017');
    insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values
      ('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000041','MAY-PRUEBA-61','entregado','entregado',120000,22800,142800,now()-interval '15 days',now()-interval '14 days'),
      ('00000000-0000-4000-8000-000000000062','00000000-0000-4000-8000-000000000042','MAY-PRUEBA-62','pagado','pendiente',200000,38000,238000,now()-interval '2 days',now()-interval '2 days'),
      ('00000000-0000-4000-8000-000000000063','00000000-0000-4000-8000-000000000043','MAY-PRUEBA-63','asignado','en_ruta',150000,28500,178500,now()-interval '3 days',now()-interval '1 hour'),
      ('00000000-0000-4000-8000-000000000064','00000000-0000-4000-8000-000000000041','MAY-PRUEBA-64','cancelado','pendiente',999999,0,999999,now()-interval '1 day',now()-interval '1 day'),
      ('00000000-0000-4000-8000-000000000065','00000000-0000-4000-8000-000000000044','MAY-AJENO-65','pagado','pendiente',1,0,1,now(),now());
    insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) values ('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000031','Bao de prueba','T-BAO',10,12000,12000),('00000000-0000-4000-8000-000000000063','00000000-0000-4000-8000-000000000032','Mechada vegetal de prueba','T-MEC',10,15000,15000);
    insert into pedido_estado_historial(pedido_id,estado_nuevo) values ('00000000-0000-4000-8000-000000000063','en_ruta');
    insert into ven_metas select tenant_id, id, date_trunc('month', now() at time zone 'America/Santiago')::date, 'visitas', 20 from ven_miembros where id='00000000-0000-4000-8000-000000000012';
insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000012','fidelizacion', least(now()+interval '1 hour', (date_trunc('day', now() at time zone 'America/Santiago') + interval '23 hours 59 minutes') at time zone 'America/Santiago') from ven_miembros where id='00000000-0000-4000-8000-000000000012';
  insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'00000000-0000-4000-8000-000000000053','00000000-0000-4000-8000-000000000012','seguimiento', now()-interval '1 day' from ven_miembros where id='00000000-0000-4000-8000-000000000012';
commit;

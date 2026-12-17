// Base Postgres real en memoria (PGlite). Aplica las migraciones REALES del portal.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const raiz = new URL('../../../', import.meta.url)
const base = process.env.PGLITE_DIR || ''
const imp = (f, m) => import(base ? pathToFileURL(`${base}/${f}`).href : m)
const { PGlite } = await imp('index.js', '@electric-sql/pglite')
const { pg_trgm } = await imp('contrib/pg_trgm.js', '@electric-sql/pglite/contrib/pg_trgm')
const { pgcrypto } = await imp('contrib/pgcrypto.js', '@electric-sql/pglite/contrib/pgcrypto')
export const sql = f => readFileSync(new URL(f, raiz), 'utf8').replace(/^﻿/, '')
export const MIG = 'supabase/migrations/portal-ventas/'
export const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export async function crear() {
  const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto } })
  await db.exec(sql('supabase/test/portal-ventas/nucleo.sql'))
  await db.exec(`insert into profiles values ('${ID(1)}','admin@prueba.local','Admin Prueba','SuperAdmin')`)
  for (const m of ['0001_rol_vendedor', '0002_tablas', '0003_funciones']) await db.exec(sql(`${MIG}${m}.sql`))
  return db
}
// Ejecuta como un usuario real: rol authenticated + JWT. Igual que PostgREST.
export async function como(db, uid, texto, params = [], rol = 'authenticated') {
  return db.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: rol })])
    await tx.exec(`set local role ${rol}`)
    return (await tx.query(texto, params)).rows
  })
}
export async function rpc(db, uid, fn, args = {}, rol) {
  if (!/^ven_[a-z0-9_]+$/.test(fn)) throw new Error('función no válida')
  const k = Object.keys(args)
  if (!k.every(x => /^[a-z_]+$/.test(x))) throw new Error('parámetro no válido')
  const v = k.map(x => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))
  return (await como(db, uid, `select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(',')}) as r`, v, rol))[0]?.r
}
// Datos FICTICIOS de prueba: dos zonas, dos empresas.
export const semilla = () => `
    insert into profiles values ('${ID(2)}','valpo@prueba.local','Vale Valpo','Vendedor'),('${ID(3)}','stgo@prueba.local','Santi Stgo','Vendedor'),
      ('${ID(4)}','sup@prueba.local','Susana Supervisora','Vendedor'),('${ID(5)}','otra@prueba.local','Otra Empresa','Vendedor'),('${ID(6)}','nadie@prueba.local','Sin Acceso','Operario'),('${ID(7)}','otro.vend@prueba.local','Vendedor Otra','Vendedor');
    insert into core_tenant(id,slug,nombre) values ('${ID(90)}','otra','Otra Empresa SpA');
    insert into ven_config(tenant_id,marca) values ('${ID(90)}','Marca Ajena');
    insert into ven_miembros(id,tenant_id,profile_id,nombre,rol) select x.id::uuid, t.id, x.p::uuid, x.n, x.r from core_tenant t,
      (values ('${ID(12)}','${ID(2)}','Vale Valpo','vendedor'),('${ID(13)}','${ID(3)}','Santi Stgo','vendedor'),('${ID(14)}','${ID(4)}','Susana Supervisora','supervisor')) x(id,p,n,r) where t.slug='alma-libre-group';
    insert into ven_miembros(id,tenant_id,profile_id,nombre,rol) values ('${ID(15)}','${ID(90)}','${ID(5)}','Admin Otra','admin'),('${ID(17)}','${ID(90)}','${ID(7)}','Vendedor Otra','vendedor');
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) select '${ID(21)}', id, 'V Región', array['valparaiso'], '{}' from core_tenant where slug='alma-libre-group';
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) select '${ID(22)}', id, 'Santiago', array['metropolitana de santiago'], '{}' from core_tenant where slug='alma-libre-group';
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) values ('${ID(23)}','${ID(90)}','Todo',array['valparaiso','metropolitana de santiago'],'{}');
    insert into ven_zona_miembros select tenant_id, z::uuid, m::uuid from core_tenant t join (values ('${ID(21)}','${ID(12)}'),('${ID(22)}','${ID(13)}'),('${ID(21)}','${ID(14)}')) x(z,m) on true join ven_zonas q on q.id=x.z::uuid and q.tenant_id=t.id;
    insert into ven_zona_miembros values ('${ID(90)}','${ID(23)}','${ID(17)}');
    insert into app_config values ('pedidos_habilitados_brotes','true');
    insert into products(id,nombre,sku,categoria,unidad,precio,stock_actual,marca,costo_total,cantidad_por_unidad_venta,condicion_almacenamiento,descripcion) values
      ('${ID(31)}','Bao de prueba','T-BAO','Baos','un',12000,500,'Brotes Asiáticos',4000,12,'congelado','Producto ficticio de prueba'),('${ID(32)}','Mechada vegetal de prueba','T-MEC','Proteínas','kg',15000,80,'Brotes Asiáticos',6000,1,'congelado','Producto ficticio de prueba'),
      ('${ID(33)}','Gyoza de prueba','T-GYO','Gyozas','un',9000,0,'Brotes Asiáticos',3000,20,'congelado','Producto ficticio de prueba'),('${ID(34)}','Producto ajeno','X-1','Otros','un',5000,10,'Marca Ajena',1,1,'seco','');
    insert into products(id,nombre,sku,categoria,unidad,precio,stock_actual,marca,tipo_producto) values ('${ID(35)}','Harina insumo','I-1','Harinas','kg',900,10,'Brotes Asiáticos','materia_prima');
    insert into mayoristas(id,nombre,empresa,email,telefono,rut,marca,descuento_pct,direccion,comuna) values
      ('${ID(41)}','Ana Demo','Café Demo Viña','ana@prueba.local','+56911112222','76086428-5','Brotes Asiáticos',10,'Calle Demo 1','Viña del Mar'),
      ('${ID(42)}','Beto Demo','Restaurante Demo Ñuñoa','beto@prueba.local','+56933334444','77777777-7','Brotes Asiáticos',0,'Calle Demo 2','Ñuñoa'),
      ('${ID(43)}','Cata Demo','Ramen Demo Viña','cata@prueba.local','+56955556666','11111111-1','Brotes Asiáticos',0,'Calle Demo 3','Viña del Mar'),
      ('${ID(44)}','Ajeno','Cliente Ajeno','x@prueba.local','+56977778888','22222222-2','Marca Ajena',0,'Calle 4','Viña del Mar');
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select x.id::uuid, t.id, x.m::uuid, x.n, 'Contacto Demo', x.f, x.r, x.c, x.z::uuid, x.v::uuid, c.id from core_tenant t, (values
      ('${ID(51)}','${ID(41)}','Café Demo Viña','+56911112222','Valparaíso','Viña del Mar','${ID(21)}','${ID(12)}','Cafeterías'),
      ('${ID(52)}','${ID(42)}','Restaurante Demo Ñuñoa','+56933334444','Metropolitana de Santiago','Ñuñoa','${ID(22)}','${ID(13)}','Restaurantes'),
      ('${ID(53)}','${ID(43)}','Ramen Demo Viña','+56955556666','Valparaíso','Viña del Mar','${ID(21)}','${ID(12)}','Restaurantes asiáticos')) x(id,m,n,f,r,c,z,v,k)
      join ven_categorias c on c.nombre=x.k where t.slug='alma-libre-group' and c.tenant_id=t.id;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,telefono,region,comuna,zona_id,vendedor_id) values ('${ID(54)}','${ID(90)}','${ID(44)}','Cliente Ajeno','+56977778888','Valparaíso','Viña del Mar','${ID(23)}','${ID(17)}');
    insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values
      ('${ID(61)}','${ID(41)}','MAY-PRUEBA-61','entregado','entregado',120000,22800,142800,now()-interval '15 days',now()-interval '14 days'),
      ('${ID(62)}','${ID(42)}','MAY-PRUEBA-62','pagado','pendiente',200000,38000,238000,now()-interval '2 days',now()-interval '2 days'),
      ('${ID(63)}','${ID(43)}','MAY-PRUEBA-63','asignado','en_ruta',150000,28500,178500,now()-interval '3 days',now()-interval '1 hour'),
      ('${ID(64)}','${ID(41)}','MAY-PRUEBA-64','cancelado','pendiente',999999,0,999999,now()-interval '1 day',now()-interval '1 day'),
      ('${ID(65)}','${ID(44)}','MAY-AJENO-65','pagado','pendiente',1,0,1,now(),now());
    insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) values ('${ID(61)}','${ID(31)}','Bao de prueba','T-BAO',10,12000,12000),('${ID(63)}','${ID(32)}','Mechada vegetal de prueba','T-MEC',10,15000,15000);
    insert into pedido_estado_historial(pedido_id,estado_nuevo) values ('${ID(63)}','en_ruta');
    insert into ven_metas select tenant_id, id, date_trunc('month', now() at time zone 'America/Santiago')::date, 'visitas', 20 from ven_miembros where id='${ID(12)}';`
export const sembrar = db => db.exec(semilla())
// Actividades para que agenda y alertas tengan contenido en las pruebas de pantalla.
export const semillaAgenda = () => `insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'${ID(51)}','${ID(12)}','fidelizacion', least(now()+interval '1 hour', (date_trunc('day', now() at time zone 'America/Santiago') + interval '23 hours 59 minutes') at time zone 'America/Santiago') from ven_miembros where id='${ID(12)}';
  insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'${ID(53)}','${ID(12)}','seguimiento', now()-interval '1 day' from ven_miembros where id='${ID(12)}';`
// Clientes con distintos ritmos de compra, para ver la agrupación en pantalla. Se puede repetir sin duplicar.
const RITMOS = [[71, 'Sushi Marea Demo', 'Valparaíso', 'Restaurantes asiáticos', [4, 11, 18, 25, 32, 39]], [72, 'Almacén Cerro Demo', 'Valparaíso', 'Minimarkets', [8, 22, 36, 50]],
  [73, 'Hotel Costa Demo', 'Concón', 'Hoteles', [25, 55, 86]], [74, 'Cafetería Plaza Demo', 'Quilpué', 'Cafeterías', [45, 52, 60]], [75, 'Bistró Sol Demo', 'Quilpué', 'Restaurantes', []]]
export const semillaRecompra = () => RITMOS.map(([n, nombre, comuna, cat, dias]) => `
    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('${ID(n + 100)}','Contacto Demo','${nombre}','demo${n}@prueba.local','+569000000${n}','Brotes Asiáticos','Calle Demo ${n}','${comuna}') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '${ID(n)}', t.id, '${ID(n + 100)}', '${nombre}', 'Contacto Demo', '+569000000${n}', 'Valparaíso', '${comuna}', '${ID(21)}', '${ID(12)}', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='${cat}') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
${dias.map((d, i) => { const p = ID(n * 100 + i); return `    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('${p}','${ID(n + 100)}','MAY-DEMO-${n}${i}','entregado','entregado',${d % 2 ? 150000 : 90000},${d % 2 ? 28500 : 17100},${d % 2 ? 178500 : 107100},now()-interval '${d} days',now()-interval '${d - 1} days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('${ID(33)}'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)${d % 2 ? `,('${ID(31)}'::uuid,'Bao de prueba','T-BAO',5,12000,12000)` : ''}) x;` }).join('\n')}`).join('\n')

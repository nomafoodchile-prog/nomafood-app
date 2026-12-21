// Prueba de la automatización (PGlite). Correr: node supabase/test/auto-pedidos/prueba.mjs (requiere @electric-sql/pglite)
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
const dir=new URL('../../migrations/auto-pedidos/', import.meta.url).pathname
const db = new PGlite(); let ok=0, mal=0
const q = async s => (await db.query(s)).rows
const chk = (n, c) => { c ? ok++ : mal++; console.log((c?'✔':'✘')+' '+n) }
await db.exec(`
create role anon; create role authenticated;
create type app_role as enum ('Armado','Chofer','SuperAdmin'); create type estado_entrega as enum ('pendiente','cargado','en_ruta','llego_cliente','entregado','no_entregado');
create table app_config(clave text primary key, valor text);
create table profiles(id uuid primary key default gen_random_uuid(), role app_role, activo boolean default true);
create table drivers(id uuid primary key default gen_random_uuid(), profile_id uuid, nombre text, activo boolean default true);
create table products(id uuid primary key default gen_random_uuid(), nombre text, stock_actual numeric not null default 0, modalidad_produccion text);
create table mayorista_pedidos(id uuid primary key default gen_random_uuid(), estado text default 'borrador', estado_armado text not null default 'sin_asignar', picker_id uuid references profiles(id), chofer_id uuid references drivers(id), estado_entrega estado_entrega not null default 'pendiente');
create table mayorista_pedido_items(pedido_id uuid not null, producto_id uuid, cantidad numeric not null);
insert into profiles(role) values ('Armado'),('Armado'),('SuperAdmin'); update profiles set activo=false where id=(select id from profiles where role='Armado' order by id desc limit 1);
insert into drivers(profile_id,nombre) values (gen_random_uuid(),'Chofer Prueba'),(gen_random_uuid(),'Juan Real'),(null,'Sin cuenta');
insert into products(nombre,stock_actual,modalidad_produccion) values ('tutos',1000,null),('kfc',0,'contra_pedido'),('poco',3,'stock');`)
await db.exec(fs.readFileSync(dir+'0001_automatizar_pedidos.sql','utf8'))
const P = async n => (await q(`select id from products where nombre='${n}'`))[0].id
const nuevo = async (items) => { const id=(await q(`insert into mayorista_pedidos(estado) values ('pendiente_pago') returning id`))[0].id; for (const [n,c] of items) await db.exec(`insert into mayorista_pedido_items values ('${id}','${await P(n)}',${c})`); return id }
const ped = async id => (await q(`select m.*, (select nombre from drivers d where d.id=m.chofer_id) chofer, (select activo from profiles p where p.id=m.picker_id) picker_activo from mayorista_pedidos m where id='${id}'`))[0]
const st = async n => Number((await q(`select stock_actual from products where nombre='${n}'`))[0].stock_actual)

const a = await nuevo([['tutos',10],['kfc',2],['poco',5]])
chk('pendiente de pago: sin picker ni stock tocado', (await ped(a)).picker_id===null && await st('tutos')===1000)
await db.exec(`update mayorista_pedidos set estado='pagado' where id='${a}'`)
let r = await ped(a)
chk('pagado: picker activo asignado', r.picker_id && r.picker_activo===true && r.estado_armado==='asignado')
chk('pagado: stock descontado (1000-10)', await st('tutos')===990)
chk('contra pedido no se descuenta', await st('kfc')===0)
chk('no baja de 0 y anota faltante', await st('poco')===0 && (await q(`select detalle->>'faltaron' f from pedido_automatizacion_log where accion='stock_descontado' and detalle->>'cantidad'='5'`))[0].f==='2')
await db.exec(`update mayorista_pedidos set estado='pagado' where id='${a}'`)
chk('re-guardar pagado no descuenta de nuevo', await st('tutos')===990)
await db.exec(`update mayorista_pedidos set estado_armado='en_armado' where id='${a}'`)
chk('en armado: aún sin chofer', (await ped(a)).chofer_id===null)
await db.exec(`update mayorista_pedidos set estado_armado='armado' where id='${a}'`)
r = await ped(a)
chk('armado: chofer real asignado (no el de prueba ni sin cuenta)', r.chofer==='Juan Real' && r.estado_entrega==='pendiente')
await db.exec(`update mayorista_pedidos set estado='cancelado' where id='${a}'`)
chk('cancelado: stock vuelve (990+10, poco +3 real)', await st('tutos')===1000 && await st('poco')===3)
await db.exec(`update mayorista_pedidos set estado='cancelado' where id='${a}'`)
chk('cancelar 2 veces no devuelve doble', await st('tutos')===1000)
// asignación manual se respeta
const pidMan = (await q(`select id from profiles where role='SuperAdmin'`))[0].id
const b = await nuevo([['tutos',1]])
await db.exec(`update mayorista_pedidos set picker_id='${pidMan}', estado_armado='asignado' where id='${b}'`)
await db.exec(`update mayorista_pedidos set estado='pagado' where id='${b}'`)
chk('picker puesto a mano no se pisa', (await ped(b)).picker_id===pidMan)
// interruptor apagado
await db.exec(`update app_config set valor='false' where clave='automatizacion_pedidos'`)
const c = await nuevo([['tutos',1]]); const antes=await st('tutos')
await db.exec(`update mayorista_pedidos set estado='pagado' where id='${c}'`)
chk('interruptor apagado: no hace nada', (await ped(c)).picker_id===null && await st('tutos')===antes)
await db.exec(`update app_config set valor='true' where clave='automatizacion_pedidos'`)
// sin pickers
await db.exec(`update profiles set activo=false where role='Armado'`)
const d = await nuevo([['tutos',1]]); await db.exec(`update mayorista_pedidos set estado='pagado' where id='${d}'`)
chk('sin picker activo: queda sin asignar y se anota', (await ped(d)).picker_id===null && (await q(`select count(*)::int n from pedido_automatizacion_log where pedido_id='${d}' and accion='sin_picker'`))[0].n===1)
// pedido antiguo: no cambia
await db.exec(fs.readFileSync(dir+'0001_revertir.sql','utf8'))
const e = await nuevo([['tutos',1]]); const s2=await st('tutos'); await db.exec(`update mayorista_pedidos set estado='pagado' where id='${e}'`)
chk('revertir: ya no automatiza y el registro se conserva', (await ped(e)).picker_id===null && await st('tutos')===s2 && (await q(`select count(*)::int n from pedido_automatizacion_log`))[0].n>0)
console.log(`\n${ok} bien, ${mal} mal`)

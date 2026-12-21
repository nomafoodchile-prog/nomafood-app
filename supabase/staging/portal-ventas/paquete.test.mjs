// Comprueba el paquete de ensayo en Postgres local. PGLITE_DIR=… node --test …/paquete.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { crear, sembrar, rpc, ID, sql } from '../../test/portal-ventas/entorno.mjs'
import { pathToFileURL } from 'node:url'
const D = 'supabase/staging/portal-ventas/', imp = f => import(pathToFileURL(`${process.env.PGLITE_DIR}/${f}`).href)
async function vacio() {   // un proyecto Supabase recién creado: roles, auth y storage, sin tablas
  const { PGlite } = await imp('index.js'), { pg_trgm } = await imp('contrib/pg_trgm.js'), { pgcrypto } = await imp('contrib/pgcrypto.js')
  const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto } }), n = sql('supabase/test/portal-ventas/nucleo.sql')
  await db.exec(n.slice(0, n.indexOf('create type app_role'))); return db
}
test('el paquete se instala en orden y funciona', async () => {
  const db = await vacio()
  for (const f of ['1-base', '2-rol', '3-portal', '4-datos-ficticios']) await db.exec(sql(`${D}${f}.sql`))
  assert.equal((await rpc(db, ID(2), 'ven_buscar', { p_q: '', p_filtros: {} })).total_clientes, 7)
  assert.equal((await rpc(db, ID(1), 'ven_yo')).rol, 'admin')
  await db.exec('create table if not exists auth.users (id uuid, email text)'); await db.exec(sql(`${D}5-reinstalar.sql`))
  assert.equal((await rpc(db, ID(2), 'ven_buscar', { p_q: '', p_filtros: {} })).total_clientes, 7)
})
test('la actualización no borra nada y se puede repetir', async () => {
  const db = await vacio(); for (const f of ['1-base', '2-rol', '3-portal', '4-datos-ficticios']) await db.exec(sql(`${D}${f}.sql`))
  const cuenta = async () => (await db.query('select (select count(*) from ven_clientes)::int c, (select count(*) from mayorista_pedidos)::int p, (select count(*) from mayorista_pedido_items)::int i')).rows[0]
  const antes = await cuenta(); await db.exec(sql(`${D}6-actualizar.sql`)); await db.exec(sql(`${D}6-actualizar.sql`)); assert.deepEqual(await cuenta(), antes)
  await assert.rejects(rpc(db, ID(2), 'ven__yo'), /permission denied/)
})
test('se niega a correr donde ya hay tablas (producción)', async () => {
  const db = await crear()
  for (const f of ['1-base', '3-portal', '4-datos-ficticios', '5-reinstalar', '6-actualizar']) { await assert.rejects(db.exec(sql(`${D}${f}.sql`)), /ALTO/); await db.exec('rollback') }
})
test('el comparador solo lee y detecta diferencias', async () => {
  const t = sql(`${D}0-comparar-produccion.sql`); assert(!/\b(insert|update|delete|alter|drop|create|grant)\b\s/i.test(t.replace(/^--.*$/gm, '')))
  const db = await crear(); await sembrar(db)
  const nada = (await db.query(t)).rows.filter(r => !/^costos|ya existe/.test(r.revision)); assert.deepEqual(nada, [])
  await db.exec('alter table mayoristas drop column comuna cascade; alter table access_requests add column obligatoria text; update access_requests set obligatoria=1; alter table access_requests alter column obligatoria set not null')
  const r = (await db.query(t)).rows.map(x => x.detalle); assert(r.includes('mayoristas.comuna') && r.includes('access_requests.obligatoria'))
})

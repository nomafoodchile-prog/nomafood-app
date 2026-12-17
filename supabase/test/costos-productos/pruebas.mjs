// SOLO PRUEBA LOCAL: quién puede leer costos y márgenes de `products` y de recetas.
// Postgres real en memoria (PGlite) con las migraciones REALES, y la app real (next dev)
// conectada a él por un emulador mínimo de PostgREST. No usa .env.local ni producción.
// Uso: PGLITE_DIR=<…/@electric-sql/pglite/dist> node supabase/test/costos-productos/pruebas.mjs
//      SERVIR=1 deja la app abierta en http://localhost:3489 para mirarla (cookie en consola).
import http from 'node:http'
import { spawn } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const { PGlite } = await import(process.env.PGLITE_DIR ? pathToFileURL(`${process.env.PGLITE_DIR}/index.js`).href : '@electric-sql/pglite')
const raiz = fileURLToPath(new URL('../../../', import.meta.url))
const leer = f => readFileSync(raiz + f, 'utf8').replace(/^﻿/, '')
const EMU = 54378, APP = 3489, B = `http://localhost:${APP}`
const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const COSTOS = ['costo_envase', 'costo_mano_obra', 'costo_receta', 'costo_total', 'margen_bruto']
const ROLES = { gerencia: 'Gerencia', encargado: 'EncargadoProduccion', armado: 'Armado', mayorista: 'Mayorista', chofer: 'Chofer', operario: 'Operario' }
const SESION = Object.fromEntries(Object.keys(ROLES).map((k, i) => [k, ID(i + 1)]))
const P = ID(50), INSUMO = ID(51), REC = ID(60), V1 = ID(61), V2 = ID(62)   // V1 aprobada, V2 borrador

let n = 0, mal = 0
const ok = (c, t, extra) => { n++; if (!c) mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${t}${c ? '' : ' → ' + JSON.stringify(extra)}`) }

// ── Base: réplica de products + SQL reales del repo ────────────────
const db = await PGlite.create()
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'sub','')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'role' $$;
  create table profiles (id uuid primary key, role text not null);
  create function is_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = auth.uid() and role in ('SuperAdmin','Gerencia','Administracion')) $$;
  create table products (id uuid primary key default gen_random_uuid(), nombre text not null, sku text unique, descripcion text, categoria text, unidad text,
    precio numeric, stock_actual numeric default 0, activo boolean default true, imagen_url text, precio_venta numeric, created_at timestamptz default now(), updated_at timestamptz default now());
  alter table products enable row level security;
  create policy products_authenticated_read on products for select to authenticated using (true);
  create policy products_admin on products for all using (is_admin()) with check (is_admin());`)
await db.exec(leer('supabase/maestro-productos-p1.sql'))
await db.exec(leer('supabase/maestro-productos-p15-reglas.sql'))
await db.exec(leer('supabase/recetas-modulo.sql'))
const oc = leer('supabase/portal-operario-oc.sql')   // solo las políticas de lectura de recetas
const politicasAntes = oc.slice(oc.indexOf('drop policy if exists recetas_read_op'), oc.indexOf('-- ── Storage'))
await db.exec(politicasAntes)
for (const [k, r] of Object.entries(ROLES)) await db.query('insert into profiles values ($1,$2)', [SESION[k], r])
await db.query(`insert into products (id,nombre,sku,categoria,unidad,precio,stock_actual,${COSTOS.join()}) values ($1,'Producto ficticio','T-1','Baos','un',10000,5,100,200,300,600,9400)`, [P])

await db.exec(`
  insert into recetas (id,nombre,codigo,product_id) values ('${REC}','Receta ficticia','R-1','${P}');
  insert into receta_versiones (id,receta_id,version,estado,rendimiento_cantidad,rendimiento_unidad,tiempo_trabajo_min,operarios_ideal,costo_hora_mo,costo_total_lote,costo_unidad_base)
    values ('${V1}','${REC}',1,'aprobada',10,'unidad',60,1,4321,8765,876), ('${V2}','${REC}',2,'borrador',10,'unidad',60,1,4321,null,null);
  update recetas set version_activa_id = '${V1}';
  insert into receta_pasos (version_id,numero,instruccion) values ('${V1}',1,'Mezclar'),('${V2}',1,'Mezclar');`)

// Igual que PostgREST: rol del token + JWT, dentro de una transacción.
const como = (rol, uid, q, p = []) => db.transaction(async tx => {
  await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: rol })])
  await tx.exec(`set local role ${rol}`)
  return (await tx.query(q, p)).rows
})
const sesion = (quien, q, p) => como('authenticated', SESION[quien], q, p)
const negado = f => f.then(() => false, e => e.code === '42501')
const MIG = 'supabase/migrations/costos-productos/'

console.log('\n— Base de datos —')
ok((await sesion('mayorista', 'select costo_total, margen_bruto from products'))[0]?.costo_total === '600', 'ANTES de la migración: un mayorista sí leía costos (el problema existe)')
const contar = async () => JSON.stringify((await db.query(`select * from products`)).rows)
const antes = await contar()
await db.exec(leer(MIG + '0001_restringir_costos.sql')); await db.exec(leer(MIG + '0001_restringir_costos.sql'))
ok(await contar() === antes, 'La migración se puede correr dos veces y no cambia datos')
for (const quien of Object.keys(ROLES)) {
  const r = []
  for (const c of COSTOS) r.push(await negado(sesion(quien, `select ${c} from products`)), await negado(sesion(quien, `select id from products where ${c} > 0`)), await negado(sesion(quien, `select id from products order by ${c}`)))
  r.push(await negado(sesion(quien, 'select * from products')), await negado(sesion(quien, 'select to_jsonb(p) from products p')), await negado(sesion(quien, `update products set nombre = nombre returning costo_total`)))
  ok(r.every(Boolean), `${ROLES[quien]}: no lee, filtra ni ordena por costos directo desde la base`, r)
}
ok(await negado(como('anon', null, 'select costo_total from products')) && (await como('anon', null, 'select id, nombre from products')).length === 0, 'Sin sesión: ni costos ni filas')
ok((await como('service_role', null, 'select * from products'))[0].costo_total === '600', 'El servidor (service_role) sigue leyendo todo')
await db.query(`insert into product_audit_log (product_id, campo, valor_nuevo) values ($1, 'costo_total', '600')`, [P])
const hist = []; for (const q of ['gerencia', 'mayorista', 'chofer', 'operario']) hist.push((await sesion(q, 'select * from product_audit_log')).length)
ok(hist.join() === '1,0,0,0', 'El historial de cambios (que también guarda costos) lo ve Gerencia, no mayorista, chofer ni operario', hist)

// Todas las lecturas de products que hace hoy el navegador, sacadas del código.
const lecturas = new Set()
for (const f of readdirSync(raiz, { recursive: true }).filter(f => /^(app|components|lib)\/.*\.tsx?$/.test(f))) {
  const s = leer(f); if (!s.includes('supabase/client')) continue
  for (const m of s.matchAll(/from\('products'\)\s*\.select\('([^']+)'/g)) lecturas.add(`${f} → ${m[1]}`)
  for (const m of s.matchAll(/products(?:!\w+)?\(([^()]+)\)/g)) if (/^[a-z_, ]+$/.test(m[1])) lecturas.add(`${f} → ${m[1]}`)
}
const rotas = []
for (const l of lecturas) for (const quien of Object.keys(ROLES)) {
  const r = await sesion(quien, `select ${l.split(' → ')[1]} from products`).catch(e => e.message)
  if (r.length !== 1 || typeof r === 'string') rotas.push([l, quien, r])
}
ok(lecturas.size >= 10 && !rotas.length, `Las ${lecturas.size} lecturas de productos del navegador siguen funcionando con los 6 roles`, rotas)

console.log('\n— Recetas: base de datos —')
await db.exec(`insert into products (id,nombre,sku,precio,tipo_producto,visible_catalogo) values ('${INSUMO}','Harina ficticia','I-1',500,'materia_prima',false);
  insert into receta_ingredientes (version_id,producto_id,cantidad,unidad,costo_unitario_snap,costo_total_snap) values ('${V1}','${INSUMO}',3,'kilo',500,1500),('${V2}','${INSUMO}',3,'kilo',null,null);`)
const TR = ['recetas', 'receta_versiones', 'receta_pasos', 'receta_ingredientes'], PRODUCEN = ['gerencia', 'encargado', 'armado', 'operario'], FUERA = ['mayorista', 'chofer']
const CR = { receta_versiones: (await db.query(`select attname from pg_attribute where attrelid = 'receta_versiones'::regclass and attname ~ 'cost'`)).rows.map(x => x.attname), receta_ingredientes: ['costo_unitario_snap', 'costo_total_snap'] }
ok((await sesion('mayorista', 'select costo_total_lote from receta_versiones'))[0]?.costo_total_lote === '8765' && (await sesion('chofer', 'select cantidad, costo_total_snap from receta_ingredientes')).length === 2, 'ANTES: mayorista y chofer sí leían recetas y sus costos (el problema existe)')
const foto = async () => JSON.stringify(await Promise.all(TR.map(t => db.query(`select * from ${t} order by id`).then(r => r.rows)))), fotoAntes = await foto()
await db.exec(`create policy sorpresa on recetas for select using (true)`)
ok(await db.exec(leer(MIG + '0002_restringir_recetas.sql')).then(() => false, e => /sorpresa/.test(e.message)), 'Si hay una política desconocida que abre las filas, la migración se detiene')
await db.exec('rollback; drop policy sorpresa on recetas')
ok((await sesion('mayorista', 'select id from recetas')).length === 1, 'Al detenerse no deja nada a medias')
await db.exec(leer(MIG + '0002_restringir_recetas.sql')); await db.exec(leer(MIG + '0002_restringir_recetas.sql'))
ok(await foto() === fotoAntes, 'La migración de recetas se puede correr dos veces y no cambia datos')
for (const quien of Object.keys(ROLES)) {
  const r = []
  for (const [t, cols] of Object.entries(CR)) { r.push(await negado(sesion(quien, `select * from ${t}`))); for (const c of cols) r.push(await negado(sesion(quien, `select ${c} from ${t}`)), await negado(sesion(quien, `select id from ${t} where ${c} > 0`))) }
  ok(CR.receta_versiones.length === 9 && r.every(Boolean), `${ROLES[quien]}: no lee ni filtra costos de recetas directo desde la base`, r)
}
for (const quien of FUERA) ok((await Promise.all(TR.map(t => sesion(quien, `select id from ${t}`)))).every(f => f.length === 0), `${ROLES[quien]}: no ve recetas, ingredientes ni pasos`)
ok((await Promise.all(TR.map(t => como('anon', null, `select id from ${t}`)))).every(f => f.length === 0), 'Sin sesión: no ve recetas')
const lr = new Set()
for (const f of readdirSync(raiz, { recursive: true }).filter(f => /^(app|components|lib)\/.*\.tsx?$/.test(f))) {
  const s = leer(f); if (!s.includes('supabase/client')) continue
  for (const m of s.matchAll(/from\('(receta\w*)'\)\s*\.select\('([^']+)'/g)) lr.add(`${f} → ${m[1]} → ${m[2].replace(/,?\s*\w+:\w+(!\w+)?\([^()]*\)/g, '')}`)
  for (const m of s.matchAll(/:(receta\w+)!\w+\(([^()]+)\)/g)) lr.add(`${f} → ${m[1]} → ${m[2]}`)
}
const rr = []
for (const l of lr) for (const quien of PRODUCEN) { const [, t, cols] = l.split(' → '), f = await sesion(quien, `select ${cols} from ${t}`).catch(e => e.message); if (typeof f === 'string' || !f.length) rr.push([l, quien, f]) }
ok(lr.size >= 6 && !rr.length, `Las ${lr.size} lecturas de recetas del navegador siguen funcionando para quienes producen (incluye la tarea del Operario)`, rr)

// ── Emulador mínimo de Auth + PostgREST sobre esa base ─────────────
const TABLAS = ['recetas', 'receta_versiones', 'receta_ingredientes', 'receta_pasos', 'receta_audit_log', 'products', 'profiles', 'catalogos', 'product_audit_log', 'product_price_history']
const col = c => { if (!/^[a-z_]+$/.test(c)) throw new Error('columna no válida ' + c); return c }
// Recursos anidados (alias:tabla!pista(cols)) → subconsulta por la FK, con los permisos del rol.
const fks = (await db.query(`select conname, conrelid::regclass::text t, confrelid::regclass::text f, a.attname c from pg_constraint join pg_attribute a on a.attrelid = conrelid and a.attnum = conkey[1] where contype = 'f'`)).rows
const columnas = (t, sel) => !sel || sel === '*' ? '*' : sel.match(/\w+:\w+(!\w+)?\([^()]*\)|[^,]+/g).map(x => {
  const m = /^(\w+):(\w+?)(?:!(\w+))?\((.*)\)$/.exec(x = x.trim()); if (!m) return col(x)
  const fk = fks.find(k => k.t === t && k.f === m[2] && (!m[3] || m[3] === k.c || m[3] === k.conname)); if (!fk) throw new Error('relación no emulada ' + x)
  return `(select row_to_json(x) from (select ${columnas(m[2], m[4])} from ${m[2]} h where h.id = ${t}.${fk.c}) x) as ${m[1]}`
}).join()
const servidor = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), trozos = []; for await (const c of req) trozos.push(c)
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, apikey, content-type, accept-profile, content-profile, prefer, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': '*' }
  const fin = (s, d) => { res.writeHead(s, { 'Content-Type': 'application/json', ...cors }); res.end(d === undefined ? '' : JSON.stringify(d)) }
  if (req.method === 'OPTIONS') return fin(200)
  const token = (req.headers.authorization || '').replace('Bearer ', ''), uid = token.split('.')[1]
  if (u.pathname === '/auth/v1/user') return Object.values(SESION).includes(uid) ? fin(200, { id: uid, aud: 'authenticated', email: 'x@prueba.local' }) : fin(401, { msg: 'sesión inválida' })
  const t = u.pathname.replace('/rest/v1/', '')
  if (!TABLAS.includes(t)) return fin(200, [])   // el resto de la Central (campanita, menú) queda vacío
  const rol = token === 'servicio-prueba' ? 'service_role' : uid ? 'authenticated' : 'anon'
  try {
    const cond = [], vals = [], cuerpo = trozos.length ? JSON.parse(Buffer.concat(trozos)) : null
    for (const [k, v] of u.searchParams) {
      if (['select', 'order', 'limit', 'columns'].includes(k)) continue
      if (v === 'is.null') { cond.push(`${col(k)} is null`); continue }
      if (v.startsWith('in.')) { vals.push(v.slice(4, -1).split(',').map(x => x.replace(/"/g, ''))); cond.push(`${col(k)}::text = any($${vals.length})`); continue }
      if (!v.startsWith('eq.')) throw new Error('filtro no emulado ' + v)
      vals.push(v.slice(3)); cond.push(`${col(k)}::text = $${vals.length}`)
    }
    const sel = u.searchParams.get('select'), cols = columnas(t, sel), where = cond.length ? ' where ' + cond.join(' and ') : ''
    const ord = u.searchParams.get('order'), orden = ord ? ' order by ' + ord.split(',').map(o => col(o.split('.')[0]) + (o.includes('.desc') ? ' desc' : '')).join() : ''
    let q = `select ${cols} from ${t}${where}${orden}${u.searchParams.has('limit') ? ' limit ' + Number(u.searchParams.get('limit')) : ''}`
    const fila = Array.isArray(cuerpo) ? cuerpo : [cuerpo], llaves = cuerpo && Object.keys(fila[0]).map(col).join()
    if (cuerpo) vals.push(JSON.stringify(fila))
    if (req.method === 'POST') q = `insert into ${t} (${llaves}) select ${llaves} from json_populate_recordset(null::${t}, $${vals.length}::json)` + (sel ? ` returning ${cols}` : '')
    if (req.method === 'DELETE') q = `delete from ${t}${where}`
    if (req.method === 'PATCH') q = `update ${t} set (${llaves}) = (select ${llaves} from json_populate_recordset(null::${t}, $${vals.length}::json))${where}`
    const f = await como(rol, uid, q, vals)
    if (!/pgrst\.object/.test(req.headers.accept || '')) return fin(200, f)
    return f.length === 1 ? fin(200, f[0]) : fin(406, { code: 'PGRST116', message: 'no es una fila', details: `The result contains ${f.length} rows` })
  } catch (e) { fin(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }) }
}).listen(EMU, '127.0.0.1')

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(APP)], {
  cwd: raiz, stdio: ['ignore', 'ignore', 'inherit'],
  env: {
    PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1',
    NODE_OPTIONS: `--require "${fileURLToPath(new URL('../seguridad-mayoristas/solo-local.cjs', import.meta.url))}"`,
    NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${EMU}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-prueba', SUPABASE_SERVICE_ROLE_KEY: 'servicio-prueba',
  },
})
process.on('exit', () => app.kill()); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))
const cookie = quien => `sb-127-auth-token=base64-${Buffer.from(JSON.stringify({ access_token: `h.${SESION[quien]}.s`, refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: SESION[quien], email: 'x@prueba.local' } })).toString('base64url')}`
const pedir = async (quien, cuerpo, id = P) => {
  const r = await fetch(`${B}/api/central/productos${cuerpo ? '' : `?id=${id}`}`, { method: cuerpo ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(quien ? { cookie: cookie(quien) } : {}) }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) })
  return { s: r.status, d: await r.json().catch(() => ({})), cache: r.headers.get('cache-control') }
}
const sinCostos = d => !/cost|margen/i.test(JSON.stringify(d))

try {
  for (let i = 0; ; i++) { if (await fetch(`${B}/robots.txt`).then(() => true, () => false)) break; if (i > 120) throw new Error('La app no levantó'); await new Promise(r => setTimeout(r, 500)) }
  console.log('\n— Ficha de Productos (app real) —')
  for (const quien of [null, 'mayorista', 'chofer', 'operario']) { const r = await pedir(quien); ok(r.s === 403 && !r.d.producto && sinCostos(r.d), `${quien ? ROLES[quien] : 'Sin sesión'}: ficha rechazada (403)`, r) }
  for (const quien of ['gerencia', 'encargado']) { const r = await pedir(quien); ok(r.s === 200 && r.d.producto.nombre === 'Producto ficticio' && COSTOS.every(c => r.d.producto[c] != null) && r.cache === 'no-store', `${ROLES[quien]}: ficha completa con los 5 campos de costo`, r) }
  const ar = await pedir('armado'); ok(ar.s === 200 && ar.d.producto.nombre === 'Producto ficticio' && sinCostos(ar.d), 'Armado: abre la ficha pero sin costos', ar)
  ok((await pedir('gerencia', null, ID(99))).s === 404, 'Producto inexistente: 404')
  const g = await pedir('gerencia', { action: 'update', id: P, fields: { nombre: 'Producto ficticio', costo_total: 650, margen_bruto: 9350 } }), g2 = await pedir('gerencia')
  ok(g.s === 200 && Number(g2.d.producto.costo_total) === 650 && Number(g2.d.producto.margen_bruto) === 9350 && Number(g2.d.producto.costo_receta) === 300, 'Gerencia: guarda costos, quedan grabados y el resto no se borra', [g, g2])
  ok((await sesion('gerencia', `select campo from product_audit_log`)).length === 3, 'Gerencia: los cambios quedan en el historial')
  const cr = await pedir('gerencia', { action: 'create', fields: { nombre: 'Nuevo ficticio', sku: 'T-2', precio: 5000 } }); ok(cr.s === 200 && cr.d.id && (await pedir('gerencia', null, cr.d.id)).s === 200, 'Gerencia: crea un producto y abre su ficha', cr)
  for (const quien of ['mayorista', 'chofer', 'armado']) ok((await pedir(quien, { action: 'update', id: P, fields: { costo_total: 1 } })).s === 403, `${ROLES[quien]}: no puede modificar costos`)

  console.log('\n— Ficha de Recetas (app real) —')
  const rec = async (quien, q) => { const r = await fetch(`${B}/api/central/recetas?${q}`, { headers: quien ? { cookie: cookie(quien) } : {} }); return { s: r.status, d: await r.json().catch(() => ({})), cache: r.headers.get('cache-control') } }
  const acc = async (quien, cuerpo) => { const r = await fetch(`${B}/api/central/recetas`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookie(quien) }, body: JSON.stringify(cuerpo) }); return { s: r.status, d: await r.json().catch(() => ({})) } }
  for (const quien of [null, 'mayorista', 'chofer', 'operario']) { const a = await rec(quien, `id=${REC}`), b = await rec(quien, `version_id=${V1}`); ok(a.s === 403 && b.s === 403 && !a.d.receta && !b.d.version, `${quien ? ROLES[quien] : 'Sin sesión'}: receta rechazada (403)`, [a, b]) }
  for (const quien of ['gerencia', 'encargado']) { const a = await rec(quien, `id=${REC}`), b = await rec(quien, `version_id=${V1}`); ok(a.s === 200 && a.d.versiones.map(v => v.version).join() === '2,1' && Number(b.d.version.costo_hora_mo) === 4321 && Number(b.d.ingredientes[0].costo_total_snap) === 1500 && b.d.pasos.length === 1 && b.cache === 'no-store', `${ROLES[quien]}: receta completa con costos y todas sus versiones`, [a, b]) }
  const a1 = await rec('armado', `id=${REC}`), a2 = await rec('armado', `version_id=${V1}`), a3 = await rec('armado', `version_id=${V2}`)
  ok(a1.s === 200 && a1.d.versiones.length === 1 && a2.s === 200 && a2.d.ingredientes.length === 1 && a3.s === 404 && [a1, a2].every(x => !/costo_|margen/.test(JSON.stringify(x.d))), 'Armado: ve la receta aprobada sin costos, no el borrador', [a1, a2, a3])
  ok((await rec('gerencia', `id=${ID(99)}`)).s === 404 && (await rec('gerencia', '')).s === 400, 'Receta inexistente 404, sin parámetros 400')
  const gv = await acc('gerencia', { action: 'guardar_version', version_id: V2, fields: { ...(await rec('gerencia', `version_id=${V2}`)).d.version, costo_hora_mo: 5000 } })
  const ap = await acc('gerencia', { action: 'aprobar', version_id: V2 }), tras = await rec('gerencia', `version_id=${V2}`)
  ok(gv.s === 200 && ap.s === 200 && Number(tras.d.version.costo_total_lote) === 6500 && tras.d.version.estado === 'aprobada', 'Gerencia: guarda y aprueba; el costo se calcula y congela (3 × 500 + 1 h × 5.000)', [gv, ap, tras])
  const nv = await acc('gerencia', { action: 'nueva_version', receta_id: REC }); ok(nv.s === 200 && Number((await rec('gerencia', `version_id=${nv.d.version_id}`)).d.version.costo_hora_mo) === 5000, 'Gerencia: crea una versión nueva que conserva el costo hora', nv)

  if (process.env.SERVIR) { console.log('\nApp abierta. Cookies:', Object.fromEntries(Object.keys(ROLES).map(q => [q, cookie(q)]))); await new Promise(() => {}) }

  console.log('\n— Columnas nuevas y reversa —')
  await db.exec('alter table products add column costo_flete numeric; alter table products add column color text')
  ok(await negado(sesion('mayorista', 'select costo_flete from products')), 'Una columna de costo futura nace cerrada')
  await db.exec(leer(MIG + '0001_restringir_costos.sql'))
  ok(await negado(sesion('mayorista', 'select costo_flete from products')) && (await sesion('mayorista', 'select color from products')).length > 0, 'Al volver a correr la migración, la columna normal se abre y la de costo no')
  await db.exec(leer(MIG + '9999_rollback.sql'))
  ok((await sesion('gerencia', 'select * from products')).length > 0 && (await como('anon', null, 'select * from products')).length === 0, 'La reversa devuelve la lectura anterior (select *), y sin sesión sigue sin filas')
  await db.exec(leer(MIG + '9998_rollback_recetas.sql'))
  ok((await sesion('mayorista', 'select * from receta_versiones')).length === 1 && (await db.query(`select 1 from pg_policies where policyname like 'receta%_read_op' and qual like '%puede_ver%'`)).rows.length === 0, 'La reversa de recetas devuelve la lectura anterior')
  await db.exec(leer(MIG + '0002_restringir_recetas.sql')); ok((await sesion('mayorista', 'select id from recetas')).length === 0, 'Y se puede volver a aplicar')
} catch (e) { mal++; console.log('FALLA prueba interrumpida:', e) }
console.log(`\n${n - mal}/${n} correctas`)
app.kill(); servidor.close(); process.exit(mal ? 1 : 0)

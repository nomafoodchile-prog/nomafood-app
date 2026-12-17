// SOLO PRUEBA LOCAL: quién puede leer costos y márgenes de `products`.
// Postgres real en memoria (PGlite) con la migración REAL, y la app real (next dev)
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
const P = ID(50)

let n = 0, mal = 0
const ok = (c, t, extra) => { n++; if (!c) mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${t}${c ? '' : ' → ' + JSON.stringify(extra)}`) }

// ── Base: réplica de products + SQL reales del repo ────────────────
const db = await PGlite.create()
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'sub','')::uuid $$;
  create table profiles (id uuid primary key, role text not null);
  create function is_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = auth.uid() and role in ('SuperAdmin','Gerencia','Administracion')) $$;
  create table products (id uuid primary key default gen_random_uuid(), nombre text not null, sku text unique, descripcion text, categoria text, unidad text,
    precio numeric, stock_actual numeric default 0, activo boolean default true, imagen_url text, precio_venta numeric, created_at timestamptz default now(), updated_at timestamptz default now());
  alter table products enable row level security;
  create policy products_authenticated_read on products for select to authenticated using (true);
  create policy products_admin on products for all using (is_admin()) with check (is_admin());`)
await db.exec(leer('supabase/maestro-productos-p1.sql'))
await db.exec(leer('supabase/maestro-productos-p15-reglas.sql'))
for (const [k, r] of Object.entries(ROLES)) await db.query('insert into profiles values ($1,$2)', [SESION[k], r])
await db.query(`insert into products (id,nombre,sku,categoria,unidad,precio,stock_actual,${COSTOS.join()}) values ($1,'Producto ficticio','T-1','Baos','un',10000,5,100,200,300,600,9400)`, [P])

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

// ── Emulador mínimo de Auth + PostgREST sobre esa base ─────────────
const TABLAS = ['products', 'profiles', 'catalogos', 'product_audit_log', 'product_price_history']
const col = c => { if (!/^[a-z_]+$/.test(c)) throw new Error('columna no válida ' + c); return c }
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
      if (!v.startsWith('eq.')) throw new Error('filtro no emulado ' + v)
      vals.push(v.slice(3)); cond.push(`${col(k)}::text = $${vals.length}`)
    }
    const sel = u.searchParams.get('select'), cols = !sel || sel === '*' ? '*' : sel.split(',').map(col).join(), where = cond.length ? ' where ' + cond.join(' and ') : ''
    const ord = u.searchParams.get('order'), orden = ord ? ' order by ' + ord.split(',').map(o => col(o.split('.')[0]) + (o.includes('.desc') ? ' desc' : '')).join() : ''
    let q = `select ${cols} from ${t}${where}${orden}`
    const fila = Array.isArray(cuerpo) ? cuerpo : [cuerpo], llaves = cuerpo && Object.keys(fila[0]).map(col).join()
    if (cuerpo) vals.push(JSON.stringify(fila))
    if (req.method === 'POST') q = `insert into ${t} (${llaves}) select ${llaves} from json_populate_recordset(null::${t}, $${vals.length}::json)` + (sel ? ` returning ${cols}` : '')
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

  if (process.env.SERVIR) { console.log('\nApp abierta. Cookies:', Object.fromEntries(Object.keys(ROLES).map(q => [q, cookie(q)]))); await new Promise(() => {}) }

  console.log('\n— Columnas nuevas y reversa —')
  await db.exec('alter table products add column costo_flete numeric; alter table products add column color text')
  ok(await negado(sesion('mayorista', 'select costo_flete from products')), 'Una columna de costo futura nace cerrada')
  await db.exec(leer(MIG + '0001_restringir_costos.sql'))
  ok(await negado(sesion('mayorista', 'select costo_flete from products')) && (await sesion('mayorista', 'select color from products')).length > 0, 'Al volver a correr la migración, la columna normal se abre y la de costo no')
  await db.exec(leer(MIG + '9999_rollback.sql'))
  ok((await sesion('gerencia', 'select * from products')).length > 0 && (await como('anon', null, 'select * from products')).length === 0, 'La reversa devuelve la lectura anterior (select *), y sin sesión sigue sin filas')
} catch (e) { mal++; console.log('FALLA prueba interrumpida:', e) }
console.log(`\n${n - mal}/${n} correctas`)
app.kill(); servidor.close(); process.exit(mal ? 1 : 0)

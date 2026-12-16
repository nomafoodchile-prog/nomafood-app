// SOLO PRUEBA LOCAL. Imita la API HTTP de Supabase (auth, rpc, REST básico, storage)
// sobre la base en memoria, con los roles y permisos REALES de las migraciones.
// Uso: PGLITE_DIR=… node supabase/test/portal-ventas/servidor.mjs   (puerto 54399)
import http from 'node:http'
import { createHmac, randomUUID } from 'node:crypto'
import { crear, sembrar, rpc, como, ID } from './entorno.mjs'

const PUERTO = 54399, CLAVE = process.env.CLAVE_PRUEBA || 'prueba-local-123', SEC = 'secreto-solo-prueba-local'
const db = await crear(); await sembrar(db)
// Actividades ficticias para que la agenda tenga contenido.
await db.exec(`insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'${ID(51)}','${ID(12)}','fidelizacion', now()+interval '1 hour' from ven_miembros where id='${ID(12)}';
  insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'${ID(53)}','${ID(12)}','seguimiento', now()-interval '1 day' from ven_miembros where id='${ID(12)}'`)
const archivos = new Map(), claves = new Map()
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const sello = c => createHmac('sha256', SEC).update(c).digest('base64url')
const firmar = p => { const c = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(p)}`; return `${c}.${sello(c)}` }
function leerJwt(t) {
  const [h, p, s] = String(t || '').split('.')
  if (!s || sello(`${h}.${p}`) !== s) return null
  const c = JSON.parse(Buffer.from(p, 'base64url'))
  return c.exp && c.exp < Date.now() / 1000 ? null : c
}
const usr = p => ({ id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() })
function sesion(p) {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return { access_token: firmar({ sub: p.id, role: 'authenticated', exp }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: p.id, user: usr(p) }
}
function id(s) {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error('consulta no admitida por el emulador'), { code: 'EMU' })
  return `"${s}"`
}
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }
const RESERVADAS = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']
const val = x => (x !== null && typeof x === 'object' ? JSON.stringify(x) : x)

function donde(q) {
  const w = [], v = []
  for (const [k, x] of q) {
    if (RESERVADAS.includes(k)) continue
    const [, op, r] = /^(\w+)\.(.*)$/s.exec(x) || []
    if (op === 'in') { v.push(r.slice(1, -1).split(',').map(s => s.replace(/^"|"$/g, ''))); w.push(`${id(k)}::text = any($${v.length})`) }
    else if (op === 'is' && r === 'null') w.push(`${id(k)} is null`)
    else if (OPS[op]) { v.push(r); w.push(`${id(k)}${op === 'eq' || op === 'neq' ? '::text' : ''} ${OPS[op]} $${v.length}`) }
    else id('-')
  }
  return { w: w.length ? ` where ${w.join(' and ')}` : '', v }
}
async function rest(m, tabla, q, cuerpo, quien, pref) {
  const t = id(tabla), { w, v } = donde(q), sel = q.get('select')
  const cols = sel && sel !== '*' ? sel.split(',').map(c => id(c.trim())).join(',') : '*'
  let s
  if (m === 'GET' || m === 'HEAD') {
    const o = q.get('order')?.split(',').map(x => { const [c, d] = x.split('.'); return `${id(c)} ${d === 'desc' ? 'desc' : 'asc'}` })
    s = `select ${cols} from ${t}${w}${o ? ` order by ${o}` : ''}${q.get('limit') ? ` limit ${Number(q.get('limit'))}` : ''}`
  } else if (m === 'DELETE') s = `delete from ${t}${w} returning *`
  else if (m === 'PATCH') s = `update ${t} set ${Object.keys(cuerpo).map(k => { v.push(val(cuerpo[k])); return `${id(k)}=$${v.length}` })}${w} returning *`
  else {
    const filas = Array.isArray(cuerpo) ? cuerpo : [cuerpo], c = Object.keys(filas[0]), oc = q.get('on_conflict')
    const p = filas.map(f => `(${c.map(k => { v.push(val(f[k] ?? null)); return `$${v.length}` })})`)
    const choque = oc && /merge/.test(pref) ? ` on conflict (${oc.split(',').map(id)}) do update set ${c.map(k => `${id(k)}=excluded.${id(k)}`)}` : ''
    s = `insert into ${t}(${c.map(id)}) values ${p}${choque} returning *`
  }
  return como(db, quien.sub, s, v, quien.role)
}
const perfil = async (c, x) => (await db.query(`select id,email from profiles where ${c}=$1`, [x])).rows[0]

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), r = u.pathname, trozos = []
  for await (const c of req) trozos.push(c)
  const crudo = Buffer.concat(trozos)
  const h = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,HEAD,OPTIONS', 'Access-Control-Expose-Headers': '*' }
  const fin = (s, d, x = {}) => { res.writeHead(s, { 'Content-Type': 'application/json', ...h, ...x }); res.end(d === undefined ? '' : Buffer.isBuffer(d) ? d : JSON.stringify(d)) }
  if (req.method === 'OPTIONS') return fin(204)
  try {
    const tk = (req.headers.authorization || '').replace('Bearer ', ''), cl = leerJwt(tk)
    const quien = tk === 'servicio-prueba' ? { role: 'service_role' } : cl ? { sub: cl.sub, role: 'authenticated' } : { role: 'anon' }
    const json = /json/.test(req.headers['content-type'] || '') && crudo.length ? JSON.parse(crudo) : {}
    if (r === '/auth/v1/token') {
      const renueva = u.searchParams.get('grant_type') === 'refresh_token'
      const p = renueva ? await perfil('id', json.refresh_token) : await perfil('email', json.email)
      const ok = p && (renueva || json.password === (claves.get(p.id) || CLAVE))
      return ok ? fin(200, sesion(p)) : fin(400, { error_code: 'invalid_credentials', code: 400, msg: 'Invalid login credentials' })
    }
    if (r === '/auth/v1/user') { const p = cl && await perfil('id', cl.sub); return p ? fin(200, usr(p)) : fin(401, { msg: 'sin sesión' }) }
    if (r === '/auth/v1/logout') return fin(204)
    if (r === '/auth/v1/admin/users' && req.method === 'POST') {
      if (quien.role !== 'service_role') return fin(403, { msg: 'no autorizado' })
      if (await perfil('email', json.email)) return fin(422, { msg: 'User already registered' })
      const p = { id: randomUUID(), email: json.email }
      await db.query('insert into profiles(id,email) values ($1,$2)', [p.id, p.email]); claves.set(p.id, json.password)
      return fin(200, usr(p))
    }
    if (r.startsWith('/rest/v1/rpc/')) return fin(200, (await rpc(db, quien.sub, r.slice(13), json, quien.role)) ?? null)
    if (r.startsWith('/rest/v1/')) {
      const f = await rest(req.method, r.slice(9), u.searchParams, json, quien, req.headers.prefer || ''), uno = /pgrst\.object/.test(req.headers.accept || '')
      if (uno && f.length !== 1) return fin(406, { code: 'PGRST116', message: 'no es una fila', details: `The result contains ${f.length} rows` })
      return fin(req.method === 'POST' ? 201 : 200, uno ? f[0] : f, { 'Content-Range': `0-${f.length}/${f.length}` })
    }
    if (r.startsWith('/storage/v1/object/')) {
      if (quien.role !== 'service_role') return fin(403, { message: 'no autorizado', error: 'Unauthorized', statusCode: '403' })
      const k = decodeURIComponent(r.slice(19).replace(/^authenticated\//, ''))
      if (req.method === 'POST') { archivos.set(k, crudo); return fin(200, { Key: k, Id: randomUUID() }) }
      return archivos.has(k) ? fin(200, archivos.get(k), { 'Content-Type': 'image/jpeg' }) : fin(404, { message: 'no existe' })
    }
    fin(404, { message: 'ruta no emulada' })
  } catch (e) { fin(e.code === '42501' ? 403 : 400, { code: e.code || 'X', message: e.message, details: null, hint: null }) }
}).listen(PUERTO, '127.0.0.1', () => console.log(`Supabase de prueba en http://localhost:${PUERTO}`))

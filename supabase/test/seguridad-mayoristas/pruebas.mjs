// SOLO PRUEBA LOCAL: accesos y precios del portal mayorista contra la app real
// (next dev) y un Supabase simulado en memoria. No usa .env.local ni producción.
// Uso: node supabase/test/seguridad-mayoristas/pruebas.mjs   (APP_DIR=… para probar otra copia)
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash, randomUUID } from 'node:crypto'

const EMU = 54377, APP = 3488, B = `http://localhost:${APP}`
const raiz = process.env.APP_DIR || fileURLToPath(new URL('../../../', import.meta.url))
const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const BROTES = 'Brotes Asiáticos', NOMMA = 'NOMMA FOOD'

// ── Datos ficticios ────────────────────────────────────────────────
const prod = (n, x) => ({ id: ID(n), nombre: `Producto ${n}`, sku: `SKU-${n}`, unidad: 'caja', precio: 20000, marca: BROTES, activo: true, visible_catalogo: true, tipo_producto: 'terminado_fabricado', stock_actual: 50, modalidad_produccion: 'stock', ...x })
const T = {
  profiles: [
    { id: ID(1), role: 'Gerencia' }, { id: ID(2), role: 'Mayorista' }, { id: ID(3), role: 'Chofer' }, { id: ID(4), role: 'Armado' },
  ],
  mayoristas: [
    { id: ID(11), nombre: 'Cliente Brotes', email: 'brotes@prueba.local', marca: BROTES, descuento_pct: 10, activo: true, token: 'tok-brotes', direccion: 'Calle Ficticia 1', telefono: '+56900000001', profile_id: ID(2) },
    { id: ID(12), nombre: 'Cliente Nomma', email: 'nomma@prueba.local', marca: NOMMA, descuento_pct: 0, activo: true, token: 'tok-nomma', direccion: null, telefono: null },
  ],
  products: [
    prod(21), prod(22, { stock_actual: 0, modalidad_produccion: 'contra_pedido' }), prod(23, { activo: false }), prod(24, { visible_catalogo: false }),
    prod(25, { marca: NOMMA, precio: 40000 }), prod(26, { tipo_producto: 'materia_prima' }), prod(27, { precio: 0 }),
  ],
  app_config: [{ clave: 'pedidos_habilitados_brotes', valor: 'true' }, { clave: 'pedidos_habilitados', valor: 'true' }],
  mayorista_pedidos: [], mayorista_pedido_items: [], mayorista_direcciones: [], notifications_outbox: [], access_requests: [], access_request_events: [],
}
const llamadas = []   // correos, enlaces y preferencias de pago pedidos al emulador
const SESION = { gerencia: ID(1), mayorista: ID(2), chofer: ID(3), armado: ID(4) }

// ── Emulador ───────────────────────────────────────────────────────
const servidor = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), trozos = []
  for await (const c of req) trozos.push(c)
  const texto = Buffer.concat(trozos).toString(), cuerpo = texto ? JSON.parse(texto) : {}
  const fin = (s, d) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(d === undefined ? '' : JSON.stringify(d)) }
  const r = u.pathname
  if (r === '/auth/v1/user') {
    const id = (req.headers.authorization || '').split('.')[1]
    return Object.values(SESION).includes(id) ? fin(200, { id, aud: 'authenticated', email: 'x@prueba.local' }) : fin(401, { msg: 'sesión inválida' })
  }
  if (r.startsWith('/auth/v1/') || r.startsWith('/mp/') || r.startsWith('/resend/')) {
    llamadas.push({ r, cuerpo })
    if (r === '/mp/checkout/preferences') return fin(201, { id: 'pref-1', init_point: 'https://mp.prueba/pagar' })
    return fin(200, { id: ID(2), email: cuerpo.email, action_link: 'https://enlace.prueba/recuperar' })
  }
  const filas = T[r.replace('/rest/v1/', '')]
  if (!filas) return fin(404, { message: `tabla no emulada ${r}` })
  const uno = /pgrst\.object/.test(req.headers.accept || '')
  const salida = f => uno ? (f.length === 1 ? fin(200, f[0]) : fin(406, { code: 'PGRST116', message: 'no es una fila', details: `The result contains ${f.length} rows` })) : fin(200, f)
  if (req.method === 'POST') {
    const nuevas = (Array.isArray(cuerpo) ? cuerpo : [cuerpo]).map(f => ({ id: randomUUID(), numero_pedido: 'MAY-PRUEBA', ...f }))
    filas.push(...nuevas); return salida(nuevas)
  }
  const ok = filas.filter(f => [...u.searchParams].every(([k, v]) => {
    if (['select', 'order', 'limit', 'columns'].includes(k)) return true
    const [, op, x] = /^(\w+)\.(.*)$/s.exec(v)
    if (op === 'eq') return String(f[k]) === x
    if (op === 'in') return x.slice(1, -1).split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(f[k]))
    throw new Error(`filtro no emulado ${v}`)
  }))
  if (req.method === 'PATCH') ok.forEach(f => Object.assign(f, cuerpo))
  salida(ok)
}).listen(EMU, '127.0.0.1')

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(APP)], {
  cwd: raiz, stdio: ['ignore', 'ignore', 'inherit'],
  env: {
    PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1',
    NODE_OPTIONS: `--require "${fileURLToPath(new URL('./solo-local.cjs', import.meta.url))}"`,
    NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${EMU}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-prueba', SUPABASE_SERVICE_ROLE_KEY: 'servicio-prueba',
    MERCADO_PAGO_ACCESS_TOKEN: 'mp-prueba', MERCADOPAGO_ACCESS_TOKEN: '', RESEND_API_KEY: 'resend-prueba', WHOLESALE_BROTES_RESEND_KEY: '', WHATSAPP_ACCESS_TOKEN: '',
  },
})
process.on('exit', () => app.kill())

// ── Ayudas ─────────────────────────────────────────────────────────
let n = 0, mal = 0
const ok = (c, t, extra) => { n++; if (!c) mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${t}${c ? '' : ' → ' + JSON.stringify(extra)}`) }
const cookie = quien => {
  const s = { access_token: `h.${SESION[quien] || quien}.s`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: SESION[quien] } }
  return `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(s)).toString('base64url')}`
}
const post = async (ruta, cuerpo, quien) => {
  const r = await fetch(B + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(quien ? { cookie: cookie(quien) } : {}) }, body: JSON.stringify(cuerpo) })
  return { s: r.status, d: await r.json().catch(() => ({})) }
}
const pedir = async (items, extra = {}, token = 'tok-brotes') => {
  const antes = T.mayorista_pedidos.length
  const r = await post(`/api/portal/mayoristas/${token}/pedido`, { items, metodo_pago: 'transferencia', ...extra })
  const creado = T.mayorista_pedidos.length > antes ? T.mayorista_pedidos.at(-1) : null
  return { ...r, creado, lineas: creado ? T.mayorista_pedido_items.filter(i => i.pedido_id === creado.id) : [] }
}
const item = (n, cantidad, x = {}) => ({ producto_id: ID(n), producto_nombre: `Producto ${n}`, producto_sku: `SKU-${n}`, unidad: 'caja', precio_lista: 20000, cantidad, ...x })

try {
  for (let i = 0; ; i++) { if (await fetch(`${B}/robots.txt`).then(() => true, () => false)) break; if (i > 120) throw new Error('La app no levantó'); await new Promise(r => setTimeout(r, 500)) }

  console.log('\n— Accesos —')
  for (const ruta of ['crear-cuenta', 'enviar-acceso']) {
    const url = `/api/mayoristas/${ruta}`, cuerpo = { mayorista_id: ID(11) }
    const foto = () => JSON.stringify([llamadas.length, T.mayoristas, T.notifications_outbox])
    for (const [quien, espera] of [[null, 401], ['token-inventado', 401], ['mayorista', 403], ['chofer', 403], ['armado', 403]]) {
      const antes = foto(), r = await post(url, cuerpo, quien)
      ok(r.s === espera && !r.d.link && foto() === antes, `${ruta}: ${quien || 'sin sesión'} rechazado (${espera}), sin enlace ni efectos`, r)
    }
    const r = await post(url, cuerpo, 'gerencia')
    ok(r.s === 200 && r.d.ok && r.d.link, `${ruta}: Gerencia sigue obteniendo el enlace`, r)
  }
  const cn = await post('/api/mayoristas/crear-cuenta', { mayorista_id: ID(12) }, 'gerencia')
  ok(cn.s === 200 && cn.d.emailSent && cn.d.link, 'crear-cuenta: cliente NOMMA sigue funcionando', cn)
  const re = await post('/api/portal/mayoristas/reenviar-acceso', { email: 'brotes@prueba.local' }), rx = await post('/api/portal/mayoristas/reenviar-acceso', { email: 'nadie@prueba.local' })
  ok(re.s === 200 && JSON.stringify(re.d) === '{"ok":true}' && JSON.stringify(rx.d) === '{"ok":true}', 'reenviar-acceso: público, no devuelve enlace ni revela si el correo existe', [re, rx])
  ok((await post('/api/portal/mayoristas/set-password', { token: 'inventado', password: 'secreta1' })).s === 400, 'set-password: token inventado rechazado')
  Object.assign(T.mayoristas[0], { clave_token: createHash('sha256').update('bueno').digest('hex'), clave_token_exp: new Date(Date.now() + 1e6).toISOString() })
  const s1 = await post('/api/portal/mayoristas/set-password', { token: 'bueno', password: 'secreta1' }), s2 = await post('/api/portal/mayoristas/set-password', { token: 'bueno', password: 'secreta1' })
  ok(s1.s === 200 && s2.s === 400, 'set-password: token válido sirve una sola vez', [s1, s2])

  console.log('\n— Pedidos —')
  // 10 × 20.000 con 10% = 180.000 neto + 34.200 IVA + 3.500 despacho = 217.700
  const bien = (r, t) => ok(r.s === 200 && r.creado?.subtotal === 200000 && r.creado.descuento_monto === 20000 && r.creado.neto === 180000 && r.creado.iva === 34200 && r.creado.despacho === 3500 && r.creado.total === 217700 && r.d.total === 217700
    && r.lineas.length === 1 && r.lineas[0].precio_lista === 20000 && r.lineas[0].precio_final === 18000 && r.lineas[0].producto_nombre === 'Producto 21' && r.lineas[0].producto_sku === 'SKU-21' && r.lineas[0].unidad === 'caja', t, [r.s, r.d, r.creado, r.lineas])
  const normal = await pedir([item(21, 10)]); bien(normal, 'Pedido normal: descuento, IVA, despacho y total correctos')
  ok(normal.d.metodo === 'transferencia' && normal.d.transferencia && normal.d.pedido_id && normal.d.numero && normal.creado.estado === 'pendiente_pago' && normal.creado.direccion_entrega === 'Calle Ficticia 1', 'Transferencia: misma respuesta y hereda la dirección', normal)
  for (const [precio, t] of [[10001, 'rebajado'], [999999, 'inflado'], [-5, 'negativo'], ['abc', 'no numérico'], [undefined, 'ausente']]) bien(await pedir([item(21, 10, { precio_lista: precio, precio_final: 1 })]), `Precio ${t} se corrige con el de la base`)
  bien(await pedir([item(21, 10, { producto_nombre: 'Otro', producto_sku: 'FALSO', unidad: 'pallet' })]), 'Nombre, SKU y unidad alterados se corrigen')
  bien(await pedir([item(21, 4), item(21, 6)]), 'Producto repetido se suma en una línea')
  bien(await pedir([{ ...item(21, 10), precio_final: 18000, minimo: 1 }], { notas: 'Pedido tomado por X', fecha_entrega_req: null }), 'Cuerpo del Portal de Ventas compatible')
  const rech = async (items, s, t, tk) => { const r = await pedir(items, {}, tk); ok(r.s === s && !r.creado && r.d.error, `${t} rechazado (${s})`, [r.s, r.d]) }
  for (const c of [0, -3, 1.5, 'x', null, true]) await rech([item(21, 10), item(22, c)], 400, `Cantidad ${JSON.stringify(c)}`)
  await rech([item(21, 1, { precio_lista: 999999 })], 400, 'Saltarse el mínimo inflando el precio')
  await rech([item(21, 30), item(21, 30)], 409, 'Stock burlado con líneas repetidas')
  await rech([item(21, 51)], 409, 'Más cantidad que el stock')
  for (const [p, t] of [[23, 'inactivo'], [24, 'oculto'], [25, 'de otra marca'], [26, 'interno'], [27, 'sin precio'], [99, 'inexistente']]) await rech([item(21, 10), item(p, 10)], 409, `Producto ${t}`)
  await rech([item(21, 10), { producto_nombre: 'Sin id', cantidad: 1, precio_lista: 1 }], 409, 'Línea sin producto_id')
  await rech([], 400, 'Carrito vacío'); await rech([item(21, 10)], 401, 'Token de cliente inventado', 'tok-falso')
  T.app_config[0].valor = 'false'; await rech([item(21, 10)], 403, 'Marcha blanca apagada'); T.app_config[0].valor = 'true'
  ok((await pedir([item(22, 10)])).s === 200, 'Producto contra pedido se vende sin stock')
  const nom = await pedir([item(25, 2)], {}, 'tok-nomma'); ok(nom.s === 200 && nom.creado.total === 98700, 'Cliente NOMMA: mínimo $80.000 y sin descuento', [nom.s, nom.d])

  const mp = await pedir([item(21, 10, { precio_lista: 1 })], { metodo_pago: 'mercadopago' }), pref = llamadas.findLast(l => l.r.startsWith('/mp/'))?.cuerpo
  ok(mp.s === 200 && mp.d.init_point && mp.creado.mp_preference_id === 'pref-1' && pref.external_reference === mp.creado.id && pref.items.reduce((s, i) => s + i.unit_price * i.quantity, 0) === 217700, 'Mercado Pago cobra el total real aunque el precio venga alterado', [mp.s, mp.d, pref?.items])
} catch (e) { mal++; console.log('FALLA prueba interrumpida:', e) }
console.log(`\n${n - mal}/${n} correctas`)
app.kill(); servidor.close(); process.exit(mal ? 1 : 0)

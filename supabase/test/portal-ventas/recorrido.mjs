// Prueba de punta a punta en un teléfono simulado (390x844, cámara simulada).
// Levanta y cierra sola el emulador y la app (requiere `next build` con .env.local de prueba).
// Contra el Supabase de ensayo: ver supabase/staging/portal-ventas/README.md (variable ENSAYO=1).
// Uso: PGLITE_DIR=… PUPPETEER=… CHROME=… CAPTURAS=… node recorrido.mjs
import { pathToFileURL, fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
const raiz = fileURLToPath(new URL('../../../', import.meta.url))
const S = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54399', ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'anon-prueba'
const hijos = [...(process.env.ENSAYO ? [] : [['supabase/test/portal-ventas/servidor.mjs']]), ['node_modules/next/dist/bin/next', 'start', '-p', '3477']].map(a => spawn(process.execPath, a, { cwd: raiz, stdio: ['ignore', 'ignore', 'inherit'] }))
process.on('exit', () => hijos.forEach(h => h.kill()))
for (const u of [S, 'http://localhost:3477/ventas/login']) for (let i = 0; ; i++) { if (await fetch(u).then(() => true, () => false)) break; if (i > 120) throw new Error('No levantó ' + u); await new Promise(r => setTimeout(r, 500)) }
const { default: pp } = await import(pathToFileURL(process.env.PUPPETEER).href)
const B = 'http://localhost:3477', CAP = process.env.CAPTURAS, K = process.env.CLAVE_PRUEBA || 'prueba-local-123'
const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const nav = await pp.launch({ executablePath: process.env.CHROME, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const errores = []; let n = 0, mal = 0
const ok = (c, t) => { n++; if (!c) mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${t}`) }
const dormir = ms => new Promise(r => setTimeout(r, ms))
async function telefono(correo, ancho = 390, alto = 844) {
  const ctx = await nav.createBrowserContext(); await ctx.overridePermissions(B, ['geolocation', 'camera'])
  const p = await ctx.newPage(); await p.setViewport({ width: ancho, height: alto, deviceScaleFactor: 2, isMobile: ancho < 700, hasTouch: ancho < 700 })
  await p.setGeolocation({ latitude: -33.0245, longitude: -71.5518 }); p.setDefaultTimeout(12000)
  p.on('pageerror', e => errores.push(`${p.url()} ${e.message}`)); p.on('console', m => m.type() === 'error' && errores.push(`${p.url()} ${m.text()} ${m.location()?.url || ''}`))
  await p.goto(`${B}/ventas/login`); await p.type('input[type=email]', correo); await p.type('input[type=password]', K); await p.click('form button')
  return p
}
const texto = p => p.evaluate(() => document.body.innerText)
const ver = (p, t, ms = 12000) => p.waitForFunction(x => document.body.innerText.includes(x), { timeout: ms }, t).then(() => true, () => false)
const tocar = async (p, t) => { const h = await p.waitForFunction(x => [...document.querySelectorAll('button,a,summary,label')].filter(e => e.offsetParent || e.getClientRects().length).sort((a, b) => a.innerText.length - b.innerText.length).find(e => e.innerText.trim().includes(x) && !e.disabled), {}, t); await h.evaluate(e => e.scrollIntoView({ block: 'center' })); await dormir(120); await h.evaluate(e => e.click()) }
const campo = async (p, t, v) => { const h = await p.waitForFunction(x => [...document.querySelectorAll('label')].filter(l => l.innerText.trim().startsWith(x)).map(l => l.querySelector('input,select,textarea')).find(Boolean), {}, t); if (await h.evaluate(e => e.tagName === 'SELECT')) await h.evaluate((e, v) => { const o = [...e.options].find(o => o.text.trim() === v || o.value === v); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, o.value); e.dispatchEvent(new Event('change', { bubbles: true })) }, v); else { await h.evaluate(e => { e.scrollIntoView({ block: 'center' }); e.focus(); e.select?.() }); await h.type(v) } }
const buscar = async (p, t) => { await p.waitForSelector('input[type=search]'); await p.type('input[type=search]', t) }
const foto = async (p, f) => { if (CAP) { await dormir(450); await p.screenshot({ path: `${CAP}/${f}.png` }) } }
const ir = (p, r) => p.goto(B + r, { waitUntil: 'domcontentloaded' })
const api = (p, r, o) => p.evaluate(async (r, o) => { const x = await fetch(r, o); return { s: x.status, t: (await x.text()).slice(0, 300) } }, r, o)
const token = async c => (await (await fetch(`${S}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: c, password: K }) })).json()).access_token
const rpc = async (t, f, a = {}) => { const r = await fetch(`${S}/rest/v1/rpc/${f}`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(a) }); return { s: r.status, d: await r.json() } }

try {
  const p = await telefono('valpo@prueba.local')
  ok(await ver(p, 'Mis prioridades de hoy'), 'Vendedor entra y ve su inicio'); await foto(p, '01-inicio')
  await p.evaluate(() => scrollTo(0, 620)); await foto(p, '02-inicio-cartera')
  ok(await p.$$eval('nav[aria-label="Menú principal"] a', a => a.length) === 5, 'Menú con 5 secciones')
  ok((await texto(p)).includes('Consultar catálogo') && (await texto(p)).includes('Crear pedido'), 'Los seis accesos rápidos')
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Inicio sin desborde horizontal')

  await ir(p, '/ventas/clientes'); ok(await ver(p, 'Café Demo Viña'), 'Lista de clientes'); await foto(p, '03-clientes')
  ok(!(await texto(p)).includes('Ñuñoa'), 'No aparece la cartera de Santiago')
  await buscar(p, 'restaurantes con mas de 2 dias sin comprar'); await dormir(900); ok(!(await texto(p)).includes('Café Demo'), 'Búsqueda en lenguaje natural filtra')
  await ir(p, '/ventas/clientes?global=1'); await buscar(p, 'mechda'); ok(await ver(p, 'Mechada vegetal'), 'Buscador global tolera errores de escritura'); await foto(p, '04-buscador')
  await ir(p, '/ventas/clientes?global=1'); await buscar(p, 'Restaurante Demo Ñuñoa'); await dormir(1200); ok((await texto(p)).includes('No hay clientes de tu cartera') && !(await texto(p)).includes('MAY-PRUEBA-62'), 'Buscador no revela clientes ajenos')

  await ir(p, '/ventas/clientes'); await ver(p, 'Café Demo Viña'); await tocar(p, 'Comuna'); ok(await ver(p, '2 clientes') && !(await texto(p)).includes('Ñuñoa'), 'Agrupa por comuna con cantidades, sin comunas ajenas'); await foto(p, '05a-por-comuna')
  await tocar(p, 'Recompra'); ok(await ver(p, 'Cada 2 semanas'), 'Agrupa por recompra'); await tocar(p, 'Cada semana'); ok(await ver(p, 'Sushi Marea Demo') && !(await texto(p)).includes('Almacén Cerro Demo'), 'Al abrir un grupo salen solo sus clientes'); await foto(p, '05b-por-recompra')
  await tocar(p, 'Sushi Marea Demo'); ok(await ver(p, 'Próxima compra esperada') && (await texto(p)).includes('En 6 de 6 pedidos'), 'La ficha muestra ritmo y lo que suele comprar'); await p.evaluate(() => [...document.querySelectorAll('h2')].find(h => h.innerText === 'Compras').scrollIntoView()); await foto(p, '05c-ficha-ritmo')
  await ir(p, '/ventas/clientes'); ok(await ver(p, 'Cada 2 semanas'), 'Recuerda la agrupación al volver'); await tocar(p, 'Estado'); ok(await ver(p, 'Sin primera compra'), 'Agrupa por estado'); await tocar(p, 'Activo'); ok(await ver(p, 'Hotel Costa Demo'), 'El cliente mensual al día sale activo'); await foto(p, '05d-por-estado'); await tocar(p, 'Todos')
  await ir(p, '/ventas'); await tocar(p, 'En riesgo de pérdida'); ok(await ver(p, 'Cafetería Plaza Demo') && !(await texto(p)).includes('Hotel Costa Demo'), 'El aviso de riesgo del inicio abre solo esos clientes')
  await ir(p, '/ventas/registro'); await campo(p, 'Nombre del establecimiento', 'Sushi Ficticio Concón'); await campo(p, 'Tipo de negocio', 'Restaurantes asiáticos'); await campo(p, 'Encargado de compras', 'Paz Ficticia'); await campo(p, 'Teléfono', '911112222'); await campo(p, 'Comuna', 'Concón'); await foto(p, '05-registro')
  await tocar(p, 'Guardar cliente'); ok(await ver(p, 'con el mismo teléfono'), 'Detecta duplicado propio por teléfono'); await foto(p, '06-duplicado')
  await campo(p, 'Teléfono', '987650001'); await tocar(p, 'Más datos'); await campo(p, 'RUT', '76.123.456-1'); await tocar(p, 'Guardar cliente'); ok(await ver(p, 'El RUT no es válido'), 'Rechaza RUT inválido')
  await campo(p, 'RUT', '777777777'); await tocar(p, 'Guardar cliente'); ok(await ver(p, 'Pide a tu supervisor') && !(await texto(p)).includes('Restaurante Demo'), 'RUT de cartera ajena: avisa sin revelar de quién es')
  await campo(p, 'RUT', '761234560'); await campo(p, 'Razón social', 'Sushi Ficticio SpA'); await campo(p, 'Correo', 'sushi@prueba.local'); await campo(p, 'Dirección', 'Calle Ficticia 10'); await tocar(p, 'Guardar cliente')
  ok(await ver(p, 'Registro incompleto'), 'Cliente guardado, abre su ficha'); const cli = new URL(p.url()).searchParams.get('id')
  await tocar(p, 'Enviar a aprobación'); await ver(p, 'El cliente autoriza'); await p.click('input[type=checkbox]'); await tocar(p, 'Enviar'); ok(await ver(p, 'Pendiente de aprobación'), 'Solicitud enviada a la Central'); await foto(p, '07-ficha')

  // Visita con cámara y corte de señal
  await p.evaluate(() => navigator.serviceWorker.ready); await dormir(2500)
  await ir(p, `/ventas/visita?cliente=${cli}`); await tocar(p, 'Iniciar visita'); ok(await ver(p, 'Visita en curso'), 'Visita iniciada')
  await tocar(p, 'Finalizar visita'); ok(await ver(p, 'Falta la fotografía'), 'No deja cerrar sin fotografía')
  await tocar(p, 'Abrir cámara'); await p.waitForFunction(() => document.querySelector('video')?.videoWidth > 0); await tocar(p, 'Tomar fotografía'); ok(await p.waitForSelector('img[alt="Fotografía tomada"]').then(() => true, () => false), 'Foto tomada desde la app'); await foto(p, '08-visita')
  await campo(p, '¿Cómo terminó la visita?', 'Interesado'); await campo(p, 'Observaciones', 'Le interesa probar productos. Dato ficticio.')
  await p.setOfflineMode(true); await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); ok(await ver(p, 'Visita en curso'), 'Sin señal: recargar no pierde la visita ni la foto')
  ok(await p.waitForSelector('img[alt="Fotografía tomada"]').then(() => true, () => false), 'La foto sigue en el teléfono')
  await tocar(p, 'Finalizar visita'); ok(await ver(p, 'Guardada en tu teléfono'), 'Sin señal: queda pendiente de validación'); await foto(p, '09-sin-senal')
  const t2 = await token('valpo@prueba.local'); let f = (await rpc(t2, 'ven_cliente', { p_id: cli })).d; ok(f.actividades.every(a => a.estado !== 'realizada'), 'La Central no la cuenta como realizada todavía')
  await p.setOfflineMode(false); await p.evaluate(() => dispatchEvent(new Event('online')))
  for (let i = 0; i < 20; i++) { f = (await rpc(t2, 'ven_cliente', { p_id: cli })).d; if (f.actividades.some(a => a.estado === 'realizada')) break; await dormir(500) }
  const real = f.actividades.filter(a => a.estado === 'realizada'); ok(real.length === 1 && real[0].evidencia_id, 'Al volver la señal se sincroniza una sola vez, con foto')
  ok(f.proxima?.tipo === 'visita_2', 'La segunda visita se agenda sola')
  await ir(p, `/ventas/cliente?id=${cli}`); await tocar(p, 'Ver fotografía'); ok(await p.waitForFunction(() => document.querySelector('img[alt="Establecimiento"]')?.naturalWidth > 0).then(() => true, () => false), 'La foto se abre desde la ficha')

  await ir(p, '/ventas/agenda'); ok(await ver(p, 'Café Demo Viña'), 'Agenda del día'); await tocar(p, 'Mes'); await dormir(900); await foto(p, '10-agenda'); await tocar(p, 'Semana'); ok(await ver(p, 'Sin actividades'), 'Vistas de semana y mes')
  // Catálogo, cotización y pedido
  await ir(p, `/ventas/catalogo?cliente=${ID(51)}`); ok(await ver(p, '10% de descuento autorizado'), 'Catálogo con condiciones del cliente'); ok(!/costo|margen/i.test(JSON.stringify((await rpc(t2, 'ven_catalogo', { p_cliente: ID(51) })).d)), 'El catálogo no envía costos ni márgenes')
  await tocar(p, 'Agregar'); await p.waitForSelector('input[aria-label^="Cantidad de"]'); const ca = await p.$('input[aria-label^="Cantidad de"]'); await ca.focus(); await ca.type('12'); await foto(p, '11-catalogo')
  await tocar(p, 'Revisar'); await campo(p, 'Descuento adicional', '5'); await tocar(p, 'Crear cotización'); ok(await ver(p, 'necesita aprobación'), 'Descuento fuera de límite queda por aprobar')
  await ir(p, `/ventas/catalogo?cliente=${ID(51)}`); await tocar(p, 'Agregar'); const cb = await p.waitForSelector('input[aria-label^="Cantidad de"]'); await cb.focus(); await cb.type('12'); await tocar(p, 'Revisar'); ok((await texto(p)).includes('12 × Bao de prueba'), 'Escribir la cantidad reemplaza la anterior'); await foto(p, '12-revisar'); await tocar(p, 'Crear pedido'); ok(await ver(p, 'Pedido creado'), 'Pedido creado por el flujo existente')
  await tocar(p, 'Ver pedido'); ok(await ver(p, 'Pendiente de confirmación'), 'El pedido queda pendiente hasta confirmar pago'); ok((await texto(p)).includes('Despacho'), 'El total del pedido muestra el despacho'); await foto(p, '13-pedido')
  await ir(p, `/ventas/pedido?id=${ID(63)}`); ok(await ver(p, 'En ruta'), 'Seguimiento de despacho'); await ir(p, '/ventas/alertas'); await dormir(1200); await foto(p, '14-alertas')

  // Accesos cruzados, directo contra la API (sin pasar por la pantalla)
  const st = await token('stgo@prueba.local'), ot = await token('otra@prueba.local'), ev = real[0].evidencia_id
  const A = await rpc(st, 'ven_cliente', { p_id: ID(51) }), Z = await rpc(st, 'ven_cliente', { p_id: ID(999) }); ok(A.s === 404 && Z.s === 404 && A.d.message === Z.d.message, 'Cliente ajeno e inexistente responden igual')
  ok((await rpc(ot, 'ven_cliente', { p_id: ID(51) })).s === 404, 'Otra empresa no abre el cliente, ni siendo administrador')
  ok((await rpc(st, 'ven_pedido', { p_id: ID(63) })).s === 404, 'Pedido ajeno bloqueado')
  ok((await rpc(st, 'ven_indicadores', { p_desde: '2026-01-01', p_hasta: '2026-12-31' })).s === 403, 'Vendedor no accede a indicadores gerenciales')
  ok((await rpc(st, 'ven_motor_diario')).s === 403, 'Motor interno no ejecutable por vendedores')
  const tb = await fetch(`${S}/rest/v1/ven_clientes?select=*`, { headers: { apikey: ANON, authorization: `Bearer ${st}` } }); ok(tb.status === 403, 'Lectura directa de tablas bloqueada')
  const q = await telefono('stgo@prueba.local'); await ver(q, 'Mi cartera'); ok((await api(q, `/api/portal/ventas/evidencia?id=${ev}`)).s === 404, 'Foto ajena: no encontrada')
  ok((await api(q, '/api/portal/ventas/pedido', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cliente_id: ID(51), items: [{ producto_id: ID(31), cantidad: 20 }], idem_key: crypto.randomUUID() }) })).s !== 200, 'No puede crear pedidos para un cliente ajeno')
  ok((await api(q, '/api/central/vendedores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"nombre":"x","email":"x@prueba.local"}' })).s === 403, 'Un vendedor no puede crear accesos')
  ok((await fetch(`${B}/api/cron/ventas`)).status === 401 || (await fetch(`${B}/api/cron/ventas`)).status === 403, 'Tarea diaria protegida')
  await ir(q, '/comercial/vendedores'); await dormir(800); ok(!(await texto(q)).includes('Ventas en terreno'), 'Vendedor no entra a la Central')
  const s6 = await telefono('nadie@prueba.local'); ok(await ver(s6, 'No tienes acceso al Portal de Ventas'), 'Usuario sin permiso ve un aviso claro')

  // Doble envío del mismo pedido
  const idem = crypto.randomUUID(), cuerpo = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cliente_id: ID(51), items: [{ producto_id: ID(31), cantidad: 10, precio: 1, precio_lista: 1 }], idem_key: idem }) }
  const u1 = await api(p, '/api/portal/ventas/pedido', cuerpo), u2 = await api(p, '/api/portal/ventas/pedido', cuerpo); ok(u1.s === 200 && u2.s === 200 && JSON.parse(u1.t).pedido_id === JSON.parse(u2.t).pedido_id, 'Reenviar el mismo pedido no lo duplica'); if (Number(JSON.parse(u1.t).total) !== 132020) console.log(u1.t); ok(Number(JSON.parse(u1.t).total) === 132020, 'Ignora el precio enviado por el navegador (usa el de la base)')

  // Central
  const c = await telefono('admin@prueba.local', 1360, 900); await ver(c, 'Mi cartera'); await ir(c, '/comercial/vendedores'); ok(await ver(c, 'Descuentos por aprobar'), 'Gerencia ve el panel'); await ver(c, 'Por vendedor'); await dormir(800); await foto(c, '20-central-resumen')
  await tocar(c, 'Aprobar'); await dormir(900); ok(!(await texto(c)).includes('Descuentos por aprobar'), 'Aprueba el descuento')
  await tocar(c, 'Agenda del equipo'); ok(await ver(c, 'Vale Valpo'), 'Agenda del equipo'); await tocar(c, 'Cartera'); ok(await ver(c, 'Restaurante Demo Ñuñoa'), 'Cartera completa para gerencia'); await foto(c, '21-central-cartera')
  await tocar(c, 'Equipo y zonas'); await campo(c, 'Nombre', 'Vendedor Nuevo Ficticio'); await campo(c, 'Correo', 'nuevo@prueba.local'); await tocar(c, 'Crear acceso'); ok(await ver(c, 'Acceso creado para'), 'Crea un vendedor con contraseña temporal')
  await foto(c, '22-central-equipo'); await tocar(c, 'Ajustes'); ok(await ver(c, 'Reglas comerciales'), 'Ajustes editables'); await tocar(c, 'Guardar reglas'); ok(await ver(c, 'Cambios guardados'), 'Guarda reglas')
  // Teléfono pequeño
  for (const [w, r] of [[320, '/ventas'], [320, '/ventas/clientes'], [320, '/ventas/agenda'], [320, '/ventas/catalogo'], [320, `/ventas/cliente?id=${ID(51)}`]]) { await p.setViewport({ width: w, height: 640, isMobile: true, hasTouch: true }); await ir(p, r); await dormir(900); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Sin desborde a ${w}px en ${r.split('?')[0]}`) }
} catch (e) { mal++; console.log('FALLA recorrido interrumpido:', e.message.split('\n')[0], e.stack.split('\n').find(l => l.includes('recorrido.mjs'))); const pg = (await Promise.all(nav.browserContexts().map(x => x.pages()))).flat(); for (const x of pg) console.log(x.url(), (await texto(x).catch(() => '')).slice(0, 300).replace(/\n/g, ' | ')) }
console.log(`\n${n - mal}/${n} correctas`); console.log('Errores de consola:', errores.length); [...new Set(errores)].slice(0, 15).forEach(e => console.log(' ', e.slice(0, 220)))
await nav.close(); process.exit(mal ? 1 : 0)

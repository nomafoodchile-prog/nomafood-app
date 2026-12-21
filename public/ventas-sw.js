// Solo guarda la "cáscara" de la app (pantallas vacías, JS y CSS). Nunca datos de
// clientes, respuestas de API ni fotografías.
const C = 'ventas-v1'
const P = ['/ventas', '/ventas/login', '/ventas/clientes', '/ventas/cliente', '/ventas/registro', '/ventas/agenda', '/ventas/visita', '/ventas/catalogo', '/ventas/pedidos', '/ventas/pedido', '/ventas/alertas']
async function precargar() {
  const c = await caches.open(C), js = new Set()
  for (const p of P) {
    const r = await fetch(p, { cache: 'no-store' }), h = await r.clone().text()   // leer siempre el cuerpo: libera la conexión
    if (!r.ok) continue
    await c.put(p, r)
    // Las rutas llevan paréntesis, p. ej. app/(portales)/ventas/…
    for (const u of h.match(/\/_next\/static\/[^"'\\\s]+?\.(?:js|css)/g) || []) js.add(u)
  }
  for (const u of js) if (!(await c.match(u))) { const a = await fetch(u), k = a.clone(); await a.blob(); if (a.ok) await c.put(u, k) }
}
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(precargar()) })
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ventas-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  if (u.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.open(C).then(async c => (await c.match(u.pathname)) || fetch(e.request).then(r => { if (r.ok) c.put(u.pathname, r.clone()); return r })))
  } else if (e.request.mode === 'navigate' && P.includes(u.pathname)) {
    e.respondWith(fetch(e.request).then(r => { if (r.ok && !r.redirected) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(u.pathname, k))) } return r }).catch(async () => (await caches.match(u.pathname)) || Response.error()))
  }
})

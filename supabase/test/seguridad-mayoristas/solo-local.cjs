// Precarga de las pruebas: ningún fetch sale del computador. Mercado Pago y
// Resend se desvían al emulador; cualquier otro destino externo falla.
const real = globalThis.fetch
const emu = process.env.NEXT_PUBLIC_SUPABASE_URL
globalThis.fetch = (entrada, opciones) => {
  const u = new URL(typeof entrada === 'string' || entrada instanceof URL ? entrada : entrada.url)
  if (u.hostname === 'api.mercadopago.com') return real(emu + '/mp' + u.pathname, opciones)
  if (u.hostname === 'api.resend.com') return real(emu + '/resend' + u.pathname, opciones)
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return Promise.reject(new Error('Salida bloqueada en pruebas: ' + u.hostname))
  return real(entrada, opciones)
}

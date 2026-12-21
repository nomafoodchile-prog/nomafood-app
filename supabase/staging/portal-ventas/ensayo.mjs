// Prepara usuarios y corre la app local contra el Supabase de ENSAYO.
//   node supabase/staging/portal-ventas/ensayo.mjs usuarios   → crea las cuentas ficticias
//   node supabase/staging/portal-ventas/ensayo.mjs probar     → compila y hace el recorrido completo
// Lee .env.ensayo.local (nunca se sube a Git).
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const raiz = fileURLToPath(new URL('../../../', import.meta.url)), F = raiz + '.env.ensayo.local', PRODUCCION = 'fufmwauofcqnlrfhcenq'
const salir = m => { console.error(m); process.exit(1) }
if (!existsSync(F)) salir('Falta .env.ensayo.local. Copia .env.ensayo.example y completa los tres datos.')
const env = Object.fromEntries(readFileSync(F, 'utf8').split('\n').filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
const U = env.NEXT_PUBLIC_SUPABASE_URL, A = env.NEXT_PUBLIC_SUPABASE_ANON_KEY, K = env.SUPABASE_SERVICE_ROLE_KEY
if (!U || !A || !K) salir('Faltan datos en .env.ensayo.local.')
const refs = [U, ...[A, K].map(t => { try { return Buffer.from(t.split('.')[1], 'base64url').toString() } catch { return '' } })]
if (refs.some(x => x.includes(PRODUCCION))) salir('ALTO: esos datos son de PRODUCCIÓN. No se hizo nada.')
const H = { apikey: K, authorization: `Bearer ${K}`, 'content-type': 'application/json' }
const marca = await fetch(`${U}/rest/v1/ensayo_ventas?select=creado`, { headers: H }).catch(() => null)
if (!marca?.ok) salir('ALTO: este proyecto no tiene la marca de ensayo. Corre antes 1-base.sql.')

if (process.argv[2] === 'usuarios') {
  let clave = env.CLAVE_PRUEBA
  if (!clave) { clave = randomBytes(12).toString('base64url'); appendFileSync(F, `\nCLAVE_PRUEBA=${clave}\n`) }
  const ps = await (await fetch(`${U}/rest/v1/profiles?select=id,email`, { headers: H })).json()
  for (const p of ps.filter(p => p.email.endsWith('@prueba.local'))) {
    const r = await fetch(`${U}/auth/v1/admin/users`, { method: 'POST', headers: H, body: JSON.stringify({ id: p.id, email: p.email, password: clave, email_confirm: true }) }), d = await r.json()
    console.log(r.ok && d.id === p.id ? 'creado   ' : /registered|exists/i.test(JSON.stringify(d)) ? 'ya existe' : `ERROR ${r.status}`, p.email)
  }
  console.log('La contraseña común quedó en .env.ensayo.local (CLAVE_PRUEBA).')
} else if (process.argv[2] === 'probar') {
  if (!env.CLAVE_PRUEBA) salir('Primero corre: ensayo.mjs usuarios')
  const e = { ...process.env, ...env, CRON_SECRET: randomBytes(16).toString('hex'), ENSAYO: '1' }   // gana sobre .env.local
  for (const a of [['node_modules/next/dist/bin/next', 'build'], ['supabase/test/portal-ventas/recorrido.mjs']]) { const r = spawnSync(process.execPath, a, { cwd: raiz, env: e, stdio: 'inherit' }); if (r.status) process.exit(r.status) }
} else salir('Usa: usuarios | probar')

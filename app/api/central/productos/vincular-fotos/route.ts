import { NextRequest, NextResponse } from 'next/server'
import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'
import { CATALOGO_INSUMOS_BROTES, MARCA_PORTAL_BROTES } from '@/lib/central/catalogo-insumos-brotes'

export const runtime = 'nodejs'

// Vincula la FOTO de cada insumo Brotes buscándola en Medios de WordPress
// (brotesasiaticos.cl) por el nombre del archivo. El equipo sube las fotos a
// Medios con el nombre del producto (p.ej. "salsa-de-soya-chica.jpg") y este
// endpoint cruza nombre↔archivo y pega la URL pública en la ficha. Solo rellena
// fichas de Brotes que aún no tienen foto (no pisa fotos puestas a mano).
const CENTRAL_ROLES = ['SuperAdmin', 'Administracion', 'Gerencia', 'EncargadoProduccion']
const WP_BASE = 'https://brotesasiaticos.cl'

const slugify = (v: unknown) =>
  String(v ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

async function getAuth(): Promise<{ id: string; role: string } | null> {
  const { data: { user } } = await getServerSupabase().auth.getUser()
  if (!user) return null
  const { data: profile } = await createServerClient().from('profiles').select('role').eq('id', user.id).maybeSingle()
  const role = (profile?.role as string | undefined) || ''
  if (!CENTRAL_ROLES.includes(role)) return null
  return { id: user.id, role }
}

type MediaItem = { slug?: string; source_url?: string; mime_type?: string }

async function cargarMedios(): Promise<Map<string, string>> {
  const mapa = new Map<string, string>()
  for (let page = 1; page <= 15; page++) {
    const url = `${WP_BASE}/wp-json/wp/v2/media?per_page=100&page=${page}&media_type=image&_fields=slug,source_url,mime_type`
    const r = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!r.ok) break
    const items = (await r.json()) as MediaItem[]
    if (!Array.isArray(items) || items.length === 0) break
    for (const it of items) {
      if (it.slug && it.source_url && !mapa.has(it.slug)) mapa.set(it.slug, it.source_url)
    }
    const totalPages = Number(r.headers.get('x-wp-totalpages') || '0')
    if (totalPages && page >= totalPages) break
    if (items.length < 100) break
  }
  return mapa
}

// Encuentra la URL de una foto por slug exacto, o slug con sufijo -N (WordPress
// agrega -1, -2… cuando el nombre de archivo ya existía).
function buscarFoto(medios: Map<string, string>, nombre: string): string | null {
  const base = slugify(nombre)
  if (medios.has(base)) return medios.get(base)!
  const re = new RegExp(`^${base}-\\d+$`)
  for (const [slug, url] of medios) if (re.test(slug)) return url
  return null
}

type Resultado = { nombre: string; estado: 'vinculada' | 'ya_tenia' | 'sin_foto' | 'sin_producto' }

export async function POST(_req: NextRequest) {
  const auth = await getAuth()
  if (!auth) return NextResponse.json({ error: 'No autorizado. Pide acceso de administración o gerencia.' }, { status: 403 })

  const db = createServerClient()

  let medios: Map<string, string>
  try {
    medios = await cargarMedios()
  } catch {
    return NextResponse.json({ error: 'No pude leer Medios de WordPress. Revisa que las fotos estén subidas.' }, { status: 502 })
  }
  if (medios.size === 0) {
    return NextResponse.json({ error: 'No encontré imágenes en Medios. Sube primero las fotos.' }, { status: 404 })
  }

  // Productos Brotes existentes (por nombre normalizado).
  const { data: productos } = await db.from('products')
    .select('id, nombre, foto_oficial_url').eq('marca', MARCA_PORTAL_BROTES)
  const porNombre = new Map<string, { id: string; foto: string | null }>()
  for (const p of (productos || []) as Array<{ id: string; nombre: string; foto_oficial_url: string | null }>) {
    porNombre.set(slugify(p.nombre), { id: p.id, foto: p.foto_oficial_url })
  }

  const resultados: Resultado[] = []
  for (const insumo of CATALOGO_INSUMOS_BROTES) {
    const key = slugify(insumo.nombre)
    const prod = porNombre.get(key)
    if (!prod) { resultados.push({ nombre: insumo.nombre, estado: 'sin_producto' }); continue }
    if (prod.foto && prod.foto.trim()) { resultados.push({ nombre: insumo.nombre, estado: 'ya_tenia' }); continue }
    const url = buscarFoto(medios, insumo.nombre)
    if (!url) { resultados.push({ nombre: insumo.nombre, estado: 'sin_foto' }); continue }
    const { error } = await db.from('products').update({ foto_oficial_url: url }).eq('id', prod.id)
    resultados.push({ nombre: insumo.nombre, estado: error ? 'sin_foto' : 'vinculada' })
  }

  return NextResponse.json({
    ok: true,
    vinculadas: resultados.filter(r => r.estado === 'vinculada').length,
    ya_tenian: resultados.filter(r => r.estado === 'ya_tenia').length,
    sin_foto: resultados.filter(r => r.estado === 'sin_foto').length,
    sin_producto: resultados.filter(r => r.estado === 'sin_producto').length,
    resultados,
  })
}

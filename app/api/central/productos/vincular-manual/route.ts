import { NextRequest, NextResponse } from 'next/server'
import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'
import { MARCA_PORTAL_BROTES } from '@/lib/central/catalogo-insumos-brotes'

export const runtime = 'nodejs'

// Emparejador MANUAL de fotos: lista los productos Brotes y las imágenes de
// Medios (con miniatura), para que un humano elija cuál foto va a cada producto
// cuando el nombre del archivo NO coincide con el nombre del producto.
// GET  → { productos, medios }
// POST → { product_id, foto_url } pega esa URL en la ficha del producto.
const CENTRAL_ROLES = ['SuperAdmin', 'Administracion', 'Gerencia', 'EncargadoProduccion']
const WP_BASE = 'https://brotesasiaticos.cl'

async function getAuth(): Promise<{ id: string; role: string } | null> {
  const { data: { user } } = await getServerSupabase().auth.getUser()
  if (!user) return null
  const { data: profile } = await createServerClient().from('profiles').select('role').eq('id', user.id).maybeSingle()
  const role = (profile?.role as string | undefined) || ''
  if (!CENTRAL_ROLES.includes(role)) return null
  return { id: user.id, role }
}

type MediaItem = {
  slug?: string
  source_url?: string
  title?: { rendered?: string }
  media_details?: { sizes?: { thumbnail?: { source_url?: string }; medium?: { source_url?: string } } }
}

async function cargarMedios(): Promise<Array<{ slug: string; url: string; thumb: string; title: string }>> {
  const out: Array<{ slug: string; url: string; thumb: string; title: string }> = []
  const vistos = new Set<string>()
  for (let page = 1; page <= 15; page++) {
    const url = `${WP_BASE}/wp-json/wp/v2/media?per_page=100&page=${page}&media_type=image&_fields=slug,source_url,title,media_details`
    const r = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!r.ok) break
    const items = (await r.json()) as MediaItem[]
    if (!Array.isArray(items) || items.length === 0) break
    for (const it of items) {
      if (!it.source_url || vistos.has(it.source_url)) continue
      vistos.add(it.source_url)
      const thumb = it.media_details?.sizes?.thumbnail?.source_url
        || it.media_details?.sizes?.medium?.source_url
        || it.source_url
      out.push({
        slug: it.slug || '',
        url: it.source_url,
        thumb,
        title: (it.title?.rendered || it.slug || '').trim(),
      })
    }
    const totalPages = Number(r.headers.get('x-wp-totalpages') || '0')
    if (totalPages && page >= totalPages) break
    if (items.length < 100) break
  }
  return out
}

export async function GET() {
  const auth = await getAuth()
  if (!auth) return NextResponse.json({ error: 'No autorizado. Pide acceso de administración o gerencia.' }, { status: 403 })

  const db = createServerClient()
  const { data: productos } = await db.from('products')
    .select('id, nombre, categoria, foto_oficial_url, tipo_producto')
    .eq('marca', MARCA_PORTAL_BROTES)
    .order('foto_oficial_url', { ascending: true, nullsFirst: true })
    .order('categoria', { ascending: true })

  let medios: Array<{ slug: string; url: string; thumb: string; title: string }> = []
  try {
    medios = await cargarMedios()
  } catch {
    return NextResponse.json({ error: 'No pude leer Medios de WordPress. Revisa que las fotos estén subidas.' }, { status: 502 })
  }

  return NextResponse.json({ ok: true, productos: productos || [], medios })
}

export async function POST(req: NextRequest) {
  const auth = await getAuth()
  if (!auth) return NextResponse.json({ error: 'No autorizado. Pide acceso de administración o gerencia.' }, { status: 403 })

  let body: { product_id?: string; foto_url?: string | null }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }) }

  const productId = String(body.product_id || '').trim()
  const fotoUrl = body.foto_url === null ? null : String(body.foto_url || '').trim()
  if (!productId) return NextResponse.json({ error: 'Falta product_id' }, { status: 400 })

  // Validación: la foto debe venir de Medios de Brotes (no una URL arbitraria).
  if (fotoUrl) {
    let host = ''
    try { host = new URL(fotoUrl).hostname } catch { return NextResponse.json({ error: 'URL de foto inválida' }, { status: 400 }) }
    if (host !== 'brotesasiaticos.cl' && !host.endsWith('.brotesasiaticos.cl')) {
      return NextResponse.json({ error: 'La foto debe ser de Medios (brotesasiaticos.cl)' }, { status: 400 })
    }
  }

  const db = createServerClient()
  // Solo productos de la marca Brotes (candado).
  const { data: prod } = await db.from('products').select('id, marca').eq('id', productId).maybeSingle()
  if (!prod || (prod as { marca?: string }).marca !== MARCA_PORTAL_BROTES) {
    return NextResponse.json({ error: 'Producto no encontrado o no es de Brotes' }, { status: 404 })
  }

  const { error } = await db.from('products').update({ foto_oficial_url: fotoUrl }).eq('id', productId)
  if (error) return NextResponse.json({ error: 'No pude guardar la foto' }, { status: 500 })

  return NextResponse.json({ ok: true, product_id: productId, foto_url: fotoUrl })
}

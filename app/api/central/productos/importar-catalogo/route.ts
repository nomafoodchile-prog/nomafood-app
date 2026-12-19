import { NextRequest, NextResponse } from 'next/server'
import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'
import { CATALOGO_INSUMOS_BROTES, prepararInsumo, MARCA_PORTAL_BROTES } from '@/lib/central/catalogo-insumos-brotes'

export const runtime = 'nodejs'

// Importa los INSUMOS del catálogo mayorista de Brotes al portal mayorista.
// Crea (o actualiza, si ya existe un producto con el mismo nombre) cada insumo
// como producto de REVENTA, marca 'Brotes Asiáticos', VISIBLE en catálogo, con
// su precio neto por caja cerrada. NO toca la foto (la carga el equipo luego).
// La lista es fija del lado del servidor (no se aceptan productos arbitrarios).
const CENTRAL_ROLES = ['SuperAdmin', 'Administracion', 'Gerencia', 'EncargadoProduccion']

const norm = (v: unknown) =>
  String(v ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ')

async function getAuth(): Promise<{ id: string; email: string | null; role: string } | null> {
  const { data: { user } } = await getServerSupabase().auth.getUser()
  if (!user) return null
  const { data: profile } = await createServerClient().from('profiles').select('role').eq('id', user.id).maybeSingle()
  const role = (profile?.role as string | undefined) || ''
  if (!CENTRAL_ROLES.includes(role)) return null
  return { id: user.id, email: user.email ?? null, role }
}

type Resultado = { nombre: string; estado: 'creado' | 'actualizado' | 'error'; detalle?: string }

export async function POST(_req: NextRequest) {
  const auth = await getAuth()
  if (!auth) return NextResponse.json({ error: 'No autorizado. Pide acceso de administración o gerencia.' }, { status: 403 })

  const db = createServerClient()

  // Productos existentes (para actualizar en vez de duplicar). Match por nombre.
  const { data: existentes } = await db.from('products').select('id, nombre, precio')
  const mapa = new Map<string, { id: string; precio: number | null }>()
  for (const p of (existentes || []) as Array<{ id: string; nombre: string; precio: number | null }>) {
    const k = norm(p.nombre)
    if (!mapa.has(k)) mapa.set(k, { id: p.id, precio: p.precio })
  }

  const resultados: Resultado[] = []

  for (let idx = 0; idx < CATALOGO_INSUMOS_BROTES.length; idx++) {
    const prep = prepararInsumo(CATALOGO_INSUMOS_BROTES[idx])
    const key = norm(prep.nombre)
    const exist = mapa.get(key)

    // Campos de cara a la venta/portal (comunes a crear y actualizar).
    const ventas = {
      marca: MARCA_PORTAL_BROTES,
      tipo_producto: 'reventa',
      categoria: prep.categoria,
      descripcion: prep.descripcion,
      visible_catalogo: true,
      unidad_venta: prep.unidadVenta,
      unidad: prep.unidadVenta, // columna legacy que lee el portal
      cantidad_por_unidad_venta: prep.cantidadPorUnidadVenta,
      precio: prep.precioNeto,
      activo: true,
    }

    try {
      if (exist) {
        // Actualiza SOLO campos de venta/portal; no toca foto, stock, lotes ni
        // unidad_inventario (para no romper inventario/recetas existentes).
        const { error } = await db.from('products').update(ventas).eq('id', exist.id)
        if (error) throw new Error(error.message)
        if (Number(exist.precio) !== prep.precioNeto) {
          await db.from('product_price_history').update({ vigente_hasta: new Date().toISOString() })
            .eq('product_id', exist.id).is('vigente_hasta', null)
          await db.from('product_price_history').insert({
            product_id: exist.id, precio_neto: prep.precioNeto, usuario_id: auth.id, usuario_email: auth.email,
          })
        }
        resultados.push({ nombre: prep.nombre, estado: 'actualizado' })
      } else {
        const sku = `REV-${Date.now().toString(36).toUpperCase()}${idx.toString(36).toUpperCase()}`
        const { data, error } = await db.from('products').insert({
          nombre: prep.nombre,
          sku,
          estado_ciclo: 'borrador', // combinación válida con visible para 'reventa'
          unidad_inventario: prep.unidadVenta,
          stock_actual: 0,
          // Reventa (no fabricado): sin reglas de seguridad alimentaria.
          maneja_lote: false, maneja_vencimiento: false, requiere_fechado: false, requiere_etiqueta: false,
          ...ventas,
        }).select('id').single()
        if (error) throw new Error(error.message)
        await db.from('product_price_history').insert({
          product_id: data.id, precio_neto: prep.precioNeto, usuario_id: auth.id, usuario_email: auth.email,
        })
        resultados.push({ nombre: prep.nombre, estado: 'creado' })
      }
    } catch (e) {
      resultados.push({ nombre: prep.nombre, estado: 'error', detalle: e instanceof Error ? e.message : 'error' })
    }
  }

  return NextResponse.json({
    ok: true,
    creados: resultados.filter(r => r.estado === 'creado').length,
    actualizados: resultados.filter(r => r.estado === 'actualizado').length,
    errores: resultados.filter(r => r.estado === 'error').length,
    resultados,
  })
}

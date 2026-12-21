'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, Image as ImageIcon, Search, Check, X, AlertTriangle } from 'lucide-react'

type Producto = { id: string; nombre: string; categoria: string | null; foto_oficial_url: string | null; tipo_producto: string | null }
type Medio = { slug: string; url: string; thumb: string; title: string }

export default function ProductosFotosPage() {
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [productos, setProductos] = useState<Producto[]>([])
  const [medios, setMedios] = useState<Medio[]>([])
  const [selId, setSelId] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    (async () => {
      setCargando(true); setError(null)
      try {
        const r = await fetch('/api/central/productos/vincular-manual')
        const j = await r.json()
        if (!r.ok) { setError(j.error || 'No pude cargar'); return }
        setProductos(j.productos as Producto[])
        setMedios(j.medios as Medio[])
      } catch { setError('Error de red al cargar') }
      finally { setCargando(false) }
    })()
  }, [])

  const sel = productos.find(p => p.id === selId) || null
  const conFoto = productos.filter(p => p.foto_oficial_url).length

  const mediosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    if (!q) return medios
    return medios.filter(m => m.title.toLowerCase().includes(q) || m.slug.toLowerCase().includes(q))
  }, [medios, busqueda])

  async function asignar(fotoUrl: string | null) {
    if (!sel) return
    setGuardando(true); setError(null)
    try {
      const r = await fetch('/api/central/productos/vincular-manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: sel.id, foto_url: fotoUrl }),
      })
      const j = await r.json()
      if (!r.ok) { setError(j.error || 'No pude guardar'); return }
      setProductos(prev => prev.map(p => p.id === sel.id ? { ...p, foto_oficial_url: fotoUrl } : p))
    } catch { setError('Error de red al guardar') }
    finally { setGuardando(false) }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <Link href="/comercial/productos-catalogo" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4">
        <ArrowLeft size={16} /> Volver a Insumos del catálogo
      </Link>

      <div className="flex items-start gap-3 mb-2">
        <div className="p-2 rounded-xl bg-[#143021] text-[#F0BE48]"><ImageIcon size={22} /></div>
        <div>
          <h1 className="text-xl font-semibold text-[#143021]">Emparejar fotos a los productos · Brotes</h1>
          <p className="text-sm text-gray-500">
            Elige a mano qué imagen de <b>Medios</b> va en cada producto. Útil cuando el nombre del archivo
            no coincide con el del producto. <b>1)</b> Toca un producto · <b>2)</b> toca su foto.
          </p>
        </div>
      </div>

      <div className="text-sm text-gray-600 mb-4">
        <b className="text-[#1F4D27]">{conFoto}</b> de <b>{productos.length}</b> productos con foto
        · <b className="text-[#1F4D27]">{medios.length}</b> imágenes en Medios
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {cargando ? (
        <div className="flex items-center gap-2 text-gray-500 py-16 justify-center"><Loader2 className="animate-spin" size={18} /> Cargando productos e imágenes…</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {/* Columna productos */}
          <div>
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Productos</h2>
            <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
              {productos.map(p => {
                const activo = p.id === selId
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelId(p.id)}
                    className={`w-full flex items-center gap-3 text-left rounded-xl border px-3 py-2 transition ${activo ? 'border-[#307139] bg-[#f5efdf]/60 ring-1 ring-[#307139]' : 'border-gray-200 hover:border-[#307139]/50 bg-white'}`}
                  >
                    <div className="w-12 h-12 shrink-0 rounded-lg bg-gray-50 border border-gray-100 grid place-items-center overflow-hidden">
                      {p.foto_oficial_url
                        ? <img src={p.foto_oficial_url} alt="" className="w-full h-full object-contain" />
                        : <ImageIcon size={16} className="text-gray-300" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-gray-800 truncate">{p.nombre}</div>
                      <div className="text-xs text-gray-400">{p.categoria || 'Sin categoría'}</div>
                    </div>
                    {p.foto_oficial_url
                      ? <span className="inline-flex items-center gap-1 text-[11px] text-green-700 shrink-0"><Check size={13} /> con foto</span>
                      : <span className="text-[11px] text-amber-600 shrink-0">sin foto</span>}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Columna Medios */}
          <div>
            <div className="flex items-center justify-between mb-2 gap-2">
              <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                {sel ? <>Elige la foto para: <span className="text-[#143021] normal-case">{sel.nombre}</span></> : 'Medios (elige un producto primero)'}
              </h2>
              {sel && sel.foto_oficial_url && (
                <button onClick={() => asignar(null)} disabled={guardando} className="inline-flex items-center gap-1 text-[11px] text-gray-500 hover:text-red-600 disabled:opacity-50">
                  <X size={12} /> quitar foto
                </button>
              )}
            </div>

            <div className="relative mb-3">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
                placeholder="Buscar imagen por nombre…"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-200 focus:border-[#307139] outline-none"
              />
            </div>

            {!sel ? (
              <div className="text-sm text-gray-400 border border-dashed border-gray-200 rounded-xl py-16 text-center">
                Toca un producto de la izquierda para asignarle su foto.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[62vh] overflow-y-auto pr-1">
                {mediosFiltrados.map(m => {
                  const elegida = sel.foto_oficial_url === m.url
                  return (
                    <button
                      key={m.url}
                      onClick={() => asignar(m.url)}
                      disabled={guardando}
                      title={m.title}
                      className={`relative aspect-square rounded-lg border overflow-hidden bg-white group disabled:opacity-60 ${elegida ? 'border-[#307139] ring-2 ring-[#307139]' : 'border-gray-200 hover:border-[#307139]'}`}
                    >
                      <img src={m.thumb} alt={m.title} className="w-full h-full object-contain p-1" loading="lazy" />
                      {elegida && <span className="absolute top-1 right-1 bg-[#307139] text-white rounded-full p-0.5"><Check size={12} /></span>}
                      <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[9px] leading-tight px-1 py-0.5 truncate opacity-0 group-hover:opacity-100">{m.title}</span>
                    </button>
                  )
                })}
                {mediosFiltrados.length === 0 && (
                  <div className="col-span-full text-sm text-gray-400 py-8 text-center">Sin imágenes para “{busqueda}”.</div>
                )}
              </div>
            )}
            {guardando && <div className="flex items-center gap-2 text-xs text-gray-500 mt-2"><Loader2 size={13} className="animate-spin" /> guardando…</div>}
          </div>
        </div>
      )}
    </div>
  )
}

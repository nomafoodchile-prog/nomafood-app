'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, Store, CheckCircle2, AlertTriangle, Image as ImageIcon } from 'lucide-react'
import { CATALOGO_INSUMOS_BROTES, prepararInsumo, MARCA_PORTAL_BROTES } from '@/lib/central/catalogo-insumos-brotes'

type Res = { nombre: string; estado: 'creado' | 'actualizado' | 'error'; detalle?: string }
type Resp = { ok: true; creados: number; actualizados: number; errores: number; resultados: Res[] }
type RespFotos = { ok: true; vinculadas: number; ya_tenian: number; sin_foto: number; sin_producto: number }

const clp = (n: number) => '$' + Math.round(n).toLocaleString('es-CL')

export default function CatalogoInsumosPage() {
  const [enviando, setEnviando] = useState(false)
  const [resp, setResp] = useState<Resp | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vinculando, setVinculando] = useState(false)
  const [respFotos, setRespFotos] = useState<RespFotos | null>(null)

  // Vista previa derivada del catálogo (misma fuente que usa el import real).
  const grupos = useMemo(() => {
    const m = new Map<string, ReturnType<typeof prepararInsumo>[]>()
    for (const i of CATALOGO_INSUMOS_BROTES) {
      const p = prepararInsumo(i)
      if (!m.has(p.categoria)) m.set(p.categoria, [])
      m.get(p.categoria)!.push(p)
    }
    return Array.from(m.entries())
  }, [])
  const total = CATALOGO_INSUMOS_BROTES.length

  async function importar() {
    setEnviando(true); setError(null); setResp(null)
    try {
      const r = await fetch('/api/central/productos/importar-catalogo', { method: 'POST' })
      const j = await r.json()
      if (!r.ok) { setError(j.error || 'Error al importar'); return }
      setResp(j as Resp)
    } catch {
      setError('Error de red al importar')
    } finally {
      setEnviando(false)
    }
  }

  async function vincularFotos() {
    setVinculando(true); setError(null); setRespFotos(null)
    try {
      const r = await fetch('/api/central/productos/vincular-fotos', { method: 'POST' })
      const j = await r.json()
      if (!r.ok) { setError(j.error || 'Error al vincular fotos'); return }
      setRespFotos(j as RespFotos)
    } catch {
      setError('Error de red al vincular fotos')
    } finally {
      setVinculando(false)
    }
  }

  const estadoMap = new Map<string, Res>()
  if (resp) for (const r of resp.resultados) estadoMap.set(r.nombre, r)

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      <Link href="/comercial/productos" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4">
        <ArrowLeft size={16} /> Volver a Productos
      </Link>

      <div className="flex items-start gap-3 mb-2">
        <div className="p-2 rounded-xl bg-[#143021] text-[#F0BE48]"><Store size={22} /></div>
        <div>
          <h1 className="text-xl font-semibold text-[#143021]">Insumos del catálogo mayorista · Brotes</h1>
          <p className="text-sm text-gray-500">
            Publica los {total} insumos importados del catálogo Brotes 2026 en el <b>portal mayorista de Brotes</b>.
            Marca <b>{MARCA_PORTAL_BROTES}</b> · tipo <b>reventa</b> · precio <b>neto por caja cerrada</b> (+19% IVA aparte).
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 text-xs text-[#1F4D27] bg-[#F8EDD9] rounded-lg px-3 py-2 mb-4">
        <ImageIcon size={14} className="mt-0.5 shrink-0" />
        <span>Las <b>fotos</b>: súbelas a Medios y luego usa <b>“Vincular fotos (auto)”</b> si el archivo se llama como el producto, o <b>“Emparejar fotos a mano”</b> para elegir cada imagen con miniaturas (recomendado si los nombres no coinciden). Si un insumo ya existía, se <b>actualiza</b> (no se duplica) y su foto se conserva.</span>
      </div>

      <div className="flex items-center gap-3 mb-5">
        <button
          onClick={importar}
          disabled={enviando}
          className="noma-btn-primary inline-flex items-center gap-2 text-sm disabled:opacity-60"
        >
          {enviando ? <Loader2 size={16} className="animate-spin" /> : <Store size={16} />}
          {enviando ? 'Publicando…' : `Crear / actualizar ${total} insumos en el portal Brotes`}
        </button>
        {resp && (
          <span className="text-sm text-gray-600">
            <b className="text-[#1F4D27]">{resp.creados}</b> creados · <b className="text-[#1F4D27]">{resp.actualizados}</b> actualizados
            {resp.errores > 0 && <> · <b className="text-red-600">{resp.errores}</b> con error</>}
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 mb-5">
        <button
          onClick={vincularFotos}
          disabled={vinculando}
          className="inline-flex items-center gap-2 text-sm text-[#1F4D27] border border-[#307139]/50 bg-[#f5efdf]/40 rounded-lg px-3 py-2 hover:border-[#307139] disabled:opacity-60"
        >
          {vinculando ? <Loader2 size={16} className="animate-spin" /> : <ImageIcon size={16} />}
          {vinculando ? 'Vinculando fotos…' : 'Vincular fotos desde Medios (auto)'}
        </button>
        <Link
          href="/comercial/productos-fotos"
          className="inline-flex items-center gap-2 text-sm text-[#1F4D27] border border-[#307139]/50 bg-[#f5efdf]/40 rounded-lg px-3 py-2 hover:border-[#307139]"
        >
          <ImageIcon size={16} /> Emparejar fotos a mano
        </Link>
        {respFotos && (
          <span className="text-sm text-gray-600">
            <b className="text-[#1F4D27]">{respFotos.vinculadas}</b> fotos vinculadas
            {respFotos.ya_tenian > 0 && <> · {respFotos.ya_tenian} ya tenían</>}
            {respFotos.sin_foto > 0 && <> · <b className="text-amber-600">{respFotos.sin_foto}</b> sin foto en Medios</>}
            {respFotos.sin_producto > 0 && <> · {respFotos.sin_producto} sin crear aún</>}
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      <div className="space-y-5">
        {grupos.map(([cat, items]) => (
          <div key={cat}>
            <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wide mb-2">{cat}</h2>
            <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full text-sm min-w-[520px]">
                <thead>
                  <tr className="text-left text-xs text-gray-400 uppercase border-b border-gray-100">
                    <th className="py-2 px-3">Producto</th>
                    <th className="py-2 px-3">Detalle</th>
                    <th className="py-2 px-3 text-right">Precio neto</th>
                    <th className="py-2 px-3 text-right">Con IVA</th>
                    {resp && <th className="py-2 px-3">Estado</th>}
                  </tr>
                </thead>
                <tbody>
                  {items.map(p => {
                    const est = estadoMap.get(p.nombre)
                    return (
                      <tr key={p.nombre} className="border-b border-gray-50 last:border-0">
                        <td className="py-2 px-3 font-medium text-gray-800">{p.nombre}</td>
                        <td className="py-2 px-3 text-gray-500 text-xs">{p.descripcion}</td>
                        <td className="py-2 px-3 text-right font-semibold whitespace-nowrap">{clp(p.precioNeto)}<span className="text-gray-400 font-normal"> /{p.unidadVenta}</span></td>
                        <td className="py-2 px-3 text-right text-gray-500 whitespace-nowrap">{clp(p.precioNeto * 1.19)}</td>
                        {resp && (
                          <td className="py-2 px-3">
                            {est?.estado === 'creado' && <span className="inline-flex items-center gap-1 text-green-700 text-xs"><CheckCircle2 size={14} /> Creado</span>}
                            {est?.estado === 'actualizado' && <span className="inline-flex items-center gap-1 text-blue-700 text-xs"><CheckCircle2 size={14} /> Actualizado</span>}
                            {est?.estado === 'error' && <span className="inline-flex items-center gap-1 text-red-600 text-xs" title={est.detalle}><AlertTriangle size={14} /> Error</span>}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Target, Store, ShoppingBag } from 'lucide-react'
import { clp, rangoPreset } from '@/lib/brotes/formato'
import PeriodoTabs from '../PeriodoTabs'

type PresetKey = 'mes' | 'mes_pasado' | 'anio' | 'todo'

interface Conversion {
  fuente: 'mayorista' | 'minorista'
  numero: string | null
  fecha: string | null
  cliente: string
  canal: string
  monto: number
}

export default function ConversionesPage() {
  const [preset, setPreset] = useState<PresetKey>('mes')
  const [rows, setRows] = useState<Conversion[]>([])
  const [total, setTotal] = useState(0)
  const [monto, setMonto] = useState(0)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const cargar = useCallback(async (p: PresetKey) => {
    setLoading(true); setErr(null)
    const { desde, hasta } = rangoPreset(p)
    const qs = new URLSearchParams()
    if (desde) qs.set('desde', desde)
    if (hasta) qs.set('hasta', hasta)
    try {
      const r = await fetch(`/api/portal/brotes/conversiones?${qs}`, { cache: 'no-store' })
      if (r.status === 403) { setErr('Tu cuenta no tiene acceso al portal del socio.'); setRows([]); return }
      if (!r.ok) throw new Error()
      const j = await r.json()
      setRows(j.conversiones || [])
      setTotal(j.total || 0)
      setMonto(j.montoTotal || 0)
    } catch {
      setErr('No se pudieron cargar las conversiones.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { cargar(preset) }, [preset, cargar])

  return (
    <div className="p-4 space-y-5">
      <div>
        <h1 className="text-lg font-bold text-[#1F4D27]">Conversiones</h1>
        <p className="text-sm text-[#5b6b60]">Ventas verificadas de clientes <strong>nuevos</strong> (1ª compra) atribuidas a tu pauta.</p>
      </div>

      <PeriodoTabs value={preset} onChange={setPreset} />

      {!loading && !err && (
        <div className="flex gap-3">
          <div className="flex-1 bg-white rounded-2xl border border-[#e4e0d4] p-3.5">
            <p className="text-[11px] font-semibold text-[#5b6b60] uppercase tracking-wide">Clientes nuevos</p>
            <p className="text-2xl font-extrabold text-[#1F4D27] mt-1">{total}</p>
          </div>
          <div className="flex-1 bg-white rounded-2xl border border-[#e4e0d4] p-3.5">
            <p className="text-[11px] font-semibold text-[#5b6b60] uppercase tracking-wide">Monto atribuido</p>
            <p className="text-2xl font-extrabold text-[#1F4D27] mt-1">{clp(monto)}</p>
          </div>
        </div>
      )}

      {loading && <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 text-[#307139] animate-spin" /></div>}
      {err && !loading && <div className="bg-red-50 text-red-700 rounded-xl px-4 py-3 text-sm">{err}</div>}

      {!loading && !err && rows.length === 0 && (
        <div className="text-center py-14 text-[#5b6b60]">
          <Target className="w-8 h-8 mx-auto mb-2 text-[#c9d6ca]" />
          <p className="text-sm">Sin conversiones en este período.</p>
          <p className="text-xs mt-1">Solo cuentan las 1ª compras verificadas atribuidas a tu pauta.</p>
        </div>
      )}

      {!loading && !err && rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((c, i) => (
            <div key={i} className="bg-white rounded-xl border border-[#e4e0d4] p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#eaf2ec] flex items-center justify-center text-[#307139] shrink-0">
                {c.fuente === 'mayorista' ? <Store size={17} /> : <ShoppingBag size={17} />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#1c2b22] truncate">{c.cliente}</p>
                <p className="text-[11px] text-[#5b6b60]">
                  {c.fecha || 's/f'} · {c.fuente} · canal: {c.canal}{c.numero ? ` · ${c.numero}` : ''}
                </p>
              </div>
              <p className="text-sm font-bold text-[#1F4D27] shrink-0">{clp(c.monto)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

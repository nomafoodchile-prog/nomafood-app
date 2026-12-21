'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, TrendingUp, Users, Megaphone, Wallet, AlertTriangle, Target } from 'lucide-react'
import { clp, rangoPreset } from '@/lib/brotes/formato'
import PeriodoTabs from './PeriodoTabs'

type PresetKey = 'mes' | 'mes_pasado' | 'anio' | 'todo'

interface Resumen {
  kpis: {
    ventasVerificadas: { monto: number; cantidad: number }
    conversiones: { monto: number; cantidad: number }
    clientesNuevos: number
    clientesRecurrentes: number
    inversion: number
    utilidadElegible: number
    gananciaNetaSocio: number
    totalEstimadoLiquidacion: number
    enPerdida: boolean
    liquidacionProvisional: boolean
  }
  acuerdo: { pctSocio: number; modalidad: string; definicionClienteNuevo: string; hayAcuerdoCargado: boolean }
}

export default function ResumenPage() {
  const [preset, setPreset] = useState<PresetKey>('mes')
  const [data, setData] = useState<Resumen | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const cargar = useCallback(async (p: PresetKey) => {
    setLoading(true); setErr(null)
    const { desde, hasta } = rangoPreset(p)
    const qs = new URLSearchParams()
    if (desde) qs.set('desde', desde)
    if (hasta) qs.set('hasta', hasta)
    try {
      const r = await fetch(`/api/portal/brotes/resumen?${qs}`, { cache: 'no-store' })
      if (r.status === 403) { setErr('Tu cuenta no tiene acceso al portal del socio.'); setData(null); return }
      if (!r.ok) throw new Error('Error al cargar')
      setData(await r.json())
    } catch {
      setErr('No se pudo cargar el resumen.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { cargar(preset) }, [preset, cargar])

  return (
    <div className="p-4 space-y-5">
      <div>
        <h1 className="text-lg font-bold text-[#1F4D27]">Resumen</h1>
        <p className="text-sm text-[#5b6b60]">Tus números del acuerdo, en tiempo real.</p>
      </div>

      <PeriodoTabs value={preset} onChange={setPreset} />

      {loading && (
        <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 text-[#307139] animate-spin" /></div>
      )}
      {err && !loading && (
        <div className="bg-red-50 text-red-700 rounded-xl px-4 py-3 text-sm">{err}</div>
      )}

      {data && !loading && (
        <>
          {!data.acuerdo.hayAcuerdoCargado && (
            <div className="flex items-start gap-2 bg-[#fdf8ef] border border-[#f0e4c8] rounded-xl px-3 py-2.5 text-xs text-[#8a6d2a]">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>Todavía no hay un acuerdo cargado: se muestran los valores por defecto (30% socio, aporte diferido).</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Kpi icon={<TrendingUp size={16} />} label="Ventas verificadas" value={clp(data.kpis.ventasVerificadas.monto)} sub={`${data.kpis.ventasVerificadas.cantidad} pedidos`} />
            <Kpi icon={<Target size={16} />} label="Conversiones" value={clp(data.kpis.conversiones.monto)} sub={`${data.kpis.conversiones.cantidad} clientes nuevos`} />
            <Kpi icon={<Users size={16} />} label="Clientes nuevos" value={String(data.kpis.clientesNuevos)} sub={`${data.kpis.clientesRecurrentes} recurrentes`} />
            <Kpi icon={<Megaphone size={16} />} label="Inversión en pauta" value={clp(data.kpis.inversion)} />
          </div>

          <div className="bg-[#1F4D27] text-white rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[#cfe6d3] text-xs font-semibold uppercase tracking-wide">
              <Wallet size={15} /> Tu liquidación estimada
            </div>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-3xl font-extrabold">{clp(data.kpis.totalEstimadoLiquidacion)}</p>
                <p className="text-xs text-white/70 mt-0.5">
                  A transferir este período (estimado)
                  {data.kpis.liquidacionProvisional && <span className="text-amber-200"> · provisional</span>}
                </p>
              </div>
              <div className="text-right text-xs text-white/70">
                <p>Utilidad elegible</p>
                <p className="text-base font-bold text-white">{clp(data.kpis.utilidadElegible)}</p>
              </div>
            </div>
            {data.kpis.enPerdida && (
              <p className="text-[11px] text-amber-200 bg-white/10 rounded-lg px-2.5 py-1.5">
                El período no deja utilidad: no se reparte nada inexistente.
              </p>
            )}
          </div>

          <p className="text-[11px] text-[#5b6b60] text-center">
            Reparto {Math.round(data.acuerdo.pctSocio * 100)}% socio / {Math.round((1 - data.acuerdo.pctSocio) * 100)}% empresa ·
            cliente nuevo = {data.acuerdo.definicionClienteNuevo === 'primera_compra' ? '1ª compra' : data.acuerdo.definicionClienteNuevo} ·
            coinversión {data.acuerdo.modalidad}
          </p>
        </>
      )}
    </div>
  )
}

function Kpi({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-[#e4e0d4] p-3.5">
      <div className="flex items-center gap-1.5 text-[#307139]">{icon}<span className="text-[11px] font-semibold text-[#5b6b60] uppercase tracking-wide">{label}</span></div>
      <p className="text-xl font-extrabold text-[#1F4D27] mt-1.5">{value}</p>
      {sub && <p className="text-[11px] text-[#5b6b60] mt-0.5">{sub}</p>}
    </div>
  )
}

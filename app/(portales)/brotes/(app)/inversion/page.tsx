'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Wallet, TrendingDown } from 'lucide-react'
import { clp, pct, rangoPreset } from '@/lib/brotes/formato'
import PeriodoTabs from '../PeriodoTabs'
import { SeccionHeader, EstadoBadge } from '../_ui'

type PresetKey = 'mes' | 'mes_pasado' | 'anio' | 'todo'

interface Movimiento { fecha: string | null; tipo: string; descripcion: string | null; monto: number }
interface Inversion {
  pctSocio: number
  presupuestoAprobado: number; gastoEjecutado: number
  porCategoria: { categoria: string; monto: number }[]
  responsabilidadEmpresa: number; responsabilidadSocio: number
  aporteSocioRealizado: number; aporteSocioPendiente: number
  movimientos: Movimiento[]
  hayDatos: boolean
}

const TIPO_LABEL: Record<string, string> = {
  aporte: 'Aporte del socio', recuperacion: 'Recuperación', liquidacion: 'Liquidación', ajuste: 'Ajuste',
}

export default function InversionPage() {
  const [preset, setPreset] = useState<PresetKey>('mes')
  const [d, setD] = useState<Inversion | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const cargar = useCallback(async (p: PresetKey) => {
    setLoading(true); setErr(null)
    const { desde, hasta } = rangoPreset(p)
    const qs = new URLSearchParams()
    if (desde) qs.set('desde', desde)
    if (hasta) qs.set('hasta', hasta)
    try {
      const r = await fetch(`/api/portal/brotes/inversion?${qs}`, { cache: 'no-store' })
      if (r.status === 403) { setErr('Tu cuenta no tiene acceso al portal del socio.'); setD(null); return }
      if (!r.ok) throw new Error()
      setD(await r.json())
    } catch {
      setErr('No se pudo cargar la cuenta de inversión.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { cargar(preset) }, [preset, cargar])

  return (
    <div className="p-4 space-y-5">
      <SeccionHeader
        titulo="Inversión"
        subtitulo="Cuenta corriente de la coinversión del acuerdo."
        estado={d ? (d.hayDatos ? 'real' : 'pendiente') : undefined}
      />

      <PeriodoTabs value={preset} onChange={setPreset} />

      {loading && <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 text-[#307139] animate-spin" /></div>}
      {err && !loading && <div className="bg-red-50 text-red-700 rounded-xl px-4 py-3 text-sm">{err}</div>}

      {d && !loading && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Kpi label="Presupuesto aprobado" value={clp(d.presupuestoAprobado)} />
            <Kpi label="Gasto ejecutado" value={clp(d.gastoEjecutado)} />
          </div>

          {/* Responsabilidad 70/30 sobre el gasto ejecutado */}
          <div className="bg-white rounded-2xl border border-[#e4e0d4] p-4 space-y-2.5">
            <p className="text-xs font-semibold text-[#5b6b60] uppercase tracking-wide">Responsabilidad {pct(1 - d.pctSocio)} / {pct(d.pctSocio)}</p>
            <div className="flex gap-3">
              <div className="flex-1 bg-[#eaf2ec] rounded-xl p-3 text-center">
                <p className="text-[10px] font-semibold text-[#307139] uppercase">Empresa</p>
                <p className="text-lg font-extrabold text-[#1F4D27]">{clp(d.responsabilidadEmpresa)}</p>
              </div>
              <div className="flex-1 bg-[#1F4D27] rounded-xl p-3 text-center">
                <p className="text-[10px] font-semibold text-[#cfe6d3] uppercase">Socio</p>
                <p className="text-lg font-extrabold text-white">{clp(d.responsabilidadSocio)}</p>
              </div>
            </div>
          </div>

          {/* Saldo del socio */}
          <div className="bg-white rounded-2xl border border-[#e4e0d4] p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-[#307139]"><Wallet size={15} /><span className="text-xs font-semibold text-[#5b6b60] uppercase tracking-wide">Tu aporte</span></div>
            <Mini label="Aporte realizado" value={clp(d.aporteSocioRealizado)} />
            <Mini label="Aporte pendiente" value={clp(d.aporteSocioPendiente)} />
            <p className="text-[11px] text-[#5b6b60] pt-1">
              En modalidad diferida, tu 30% de la inversión no sale de tu bolsillo: se compensa al liquidar. Aquí nunca se cobra una pérdida ni se aplica una compensación definitiva sin aprobación.
            </p>
          </div>

          {/* Por categoría */}
          {d.gastoEjecutado > 0 && (
            <div className="bg-white rounded-2xl border border-[#e4e0d4] p-4 space-y-1.5">
              <p className="text-xs font-semibold text-[#5b6b60] uppercase tracking-wide mb-1">Gasto por categoría</p>
              {d.porCategoria.filter(c => c.monto > 0).map((c, i) => (
                <Mini key={i} label={c.categoria} value={clp(c.monto)} />
              ))}
            </div>
          )}

          {/* Movimientos */}
          {d.movimientos.length > 0 ? (
            <div className="bg-white rounded-2xl border border-[#e4e0d4] overflow-hidden">
              <p className="text-xs font-semibold text-[#5b6b60] uppercase tracking-wide px-4 pt-3 pb-1">Movimientos</p>
              {d.movimientos.map((m, i) => (
                <div key={i} className="flex items-center justify-between px-4 py-2.5 border-t border-[#f0ece0]">
                  <div>
                    <p className="text-sm text-[#1c2b22]">{TIPO_LABEL[m.tipo] || m.tipo}</p>
                    <p className="text-[11px] text-[#5b6b60]">{m.fecha?.slice(0, 10) || '—'}{m.descripcion ? ` · ${m.descripcion}` : ''}</p>
                  </div>
                  <span className={`text-sm font-bold tabular-nums ${m.monto < 0 ? 'text-[#b5721a]' : 'text-[#307139]'}`}>{clp(m.monto)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-start gap-2 bg-[#f1efe8] rounded-xl px-3 py-2.5 text-xs text-[#7a7466]">
              <TrendingDown size={14} className="mt-0.5 shrink-0" />
              <span>Aún no hay movimientos ni gastos cargados en la cuenta de inversión para este período.</span>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white rounded-2xl border border-[#e4e0d4] p-3.5">
      <p className="text-[11px] font-semibold text-[#5b6b60] uppercase tracking-wide">{label}</p>
      <p className="text-xl font-extrabold text-[#1F4D27] mt-1">{value}</p>
    </div>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-[#5b6b60]">{label}</span>
      <span className="tabular-nums font-medium text-[#1c2b22]">{value}</span>
    </div>
  )
}

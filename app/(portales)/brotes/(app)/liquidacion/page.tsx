'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Info, Lock } from 'lucide-react'
import { clp, pct, rangoPreset } from '@/lib/brotes/formato'
import PeriodoTabs from '../PeriodoTabs'
import { EstadoBadge } from '../_ui'

type PresetKey = 'mes' | 'mes_pasado' | 'anio' | 'todo'

interface LineaDeduccion {
  codigo: string; nombre: string; obligatoria: boolean
  estado: 'pendiente' | 'no_aplicable' | 'estimado' | 'confirmado'
  montoCLP: number; bloquea: boolean
}
interface Liquidacion {
  estado: 'provisional' | 'completa'
  puedeAprobar: boolean
  acuerdo: { pctSocio: number; modalidad: string; fraccionAporteSocio: number; hayAcuerdoCargado: boolean }
  cascada: {
    ventasElegibles: number; costosOperativos: number; margenAntesMarketing: number
    inversionCompartida: number; resultadoDistribuible: number
  }
  reparto: { pctSocio: number; pctEmpresa: number; gananciaNetaSocio: number; gananciaNetaEmpresa: number }
  liquidacionSocio: {
    modalidad: string; parteInversionSocio: number; anticipoSocio: number
    recuperacionSocio: number; transferenciaSocio: number
  }
  deducciones: { lineas: LineaDeduccion[]; totalConocido: number; obligatoriasPendientes: string[] }
  enPerdida: boolean
  advertencias: string[]
}

const ESTADO_DED: Record<string, { txt: string; cls: string }> = {
  pendiente:    { txt: 'Pendiente',    cls: 'bg-[#fdf3e3] text-[#b5721a]' },
  no_aplicable: { txt: 'No aplica',    cls: 'bg-[#f1efe8] text-[#7a7466]' },
  estimado:     { txt: 'Estimado',     cls: 'bg-[#eef2ff] text-[#4f46e5]' },
  confirmado:   { txt: 'Confirmado',   cls: 'bg-[#eaf2ec] text-[#307139]' },
}

const MODALIDAD_LABEL: Record<string, string> = {
  diferido: 'Aporte diferido (Brotes adelanta el 100%)',
  directo: 'Aporte directo (el socio adelanta su parte)',
  mixto: 'Mixto (el socio adelanta una parte)',
}

export default function LiquidacionPage() {
  const [preset, setPreset] = useState<PresetKey>('mes')
  const [d, setD] = useState<Liquidacion | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const cargar = useCallback(async (p: PresetKey) => {
    setLoading(true); setErr(null)
    const { desde, hasta } = rangoPreset(p)
    const qs = new URLSearchParams()
    if (desde) qs.set('desde', desde)
    if (hasta) qs.set('hasta', hasta)
    try {
      const r = await fetch(`/api/portal/brotes/liquidacion?${qs}`, { cache: 'no-store' })
      if (r.status === 403) { setErr('Tu cuenta no tiene acceso al portal del socio.'); setD(null); return }
      if (!r.ok) throw new Error()
      setD(await r.json())
    } catch {
      setErr('No se pudo cargar la liquidación.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { cargar(preset) }, [preset, cargar])

  return (
    <div className="p-4 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#1F4D27]">Reparto &amp; Liquidación</h1>
          <p className="text-sm text-[#5b6b60]">Cómo se calcula tu 30%, paso a paso.</p>
        </div>
        {d && !loading && (
          <div className="mt-1 shrink-0">
            <EstadoBadge estado={d.estado === 'provisional' ? 'provisional' : 'real'} texto={d.estado === 'provisional' ? 'Provisional' : 'Completa'} />
          </div>
        )}
      </div>

      <PeriodoTabs value={preset} onChange={setPreset} />

      {loading && <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 text-[#307139] animate-spin" /></div>}
      {err && !loading && <div className="bg-red-50 text-red-700 rounded-xl px-4 py-3 text-sm">{err}</div>}

      {d && !loading && (
        <>
          {/* Aviso de liquidación provisional (no se puede aprobar ni pagar) */}
          {d.estado === 'provisional' && (
            <div className="flex items-start gap-2.5 bg-[#fdf3e3] border border-[#f0e4c8] rounded-xl px-3.5 py-3 text-xs text-[#8a6d2a]">
              <Lock size={16} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Liquidación provisional</p>
                <p className="mt-0.5">Faltan deducciones obligatorias por confirmar, así que este cálculo es estimado y <strong>no se puede aprobar ni pagar</strong> todavía. Un valor desconocido nunca se asume en cero.</p>
              </div>
            </div>
          )}

          {/* Cascada */}
          <div className="bg-white rounded-2xl border border-[#e4e0d4] overflow-hidden">
            <Fila label="Ventas netas elegibles" value={clp(d.cascada.ventasElegibles)} />
            <Fila label="− Costos operativos (conocidos)" value={`−${clp(d.cascada.costosOperativos)}`} muted />
            <Fila label="= Margen antes de marketing" value={clp(d.cascada.margenAntesMarketing)} strong />
            <Fila label="− Inversión compartida" value={`−${clp(d.cascada.inversionCompartida)}`} muted />
            <Fila label="= Resultado distribuible" value={clp(d.cascada.resultadoDistribuible)} total />
          </div>

          {/* Desglose de deducciones con ESTADO */}
          <details className="bg-white rounded-2xl border border-[#e4e0d4] px-4 py-3" open={d.estado === 'provisional'}>
            <summary className="text-xs font-semibold text-[#5b6b60] cursor-pointer">Deducciones y su estado</summary>
            <div className="mt-2.5 space-y-2">
              {d.deducciones.lineas.map(l => {
                const e = ESTADO_DED[l.estado]
                return (
                  <div key={l.codigo} className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[#1c2b22] truncate">{l.nombre}{l.obligatoria && <span className="text-[#b5721a]"> *</span>}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs tabular-nums text-[#1c2b22]">{l.estado === 'estimado' || l.estado === 'confirmado' ? clp(l.montoCLP) : '—'}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${e.cls}`}>{e.txt}</span>
                    </div>
                  </div>
                )
              })}
              <p className="text-[11px] text-[#5b6b60] pt-1">* obligatoria. Solo suman al costo las deducciones estimadas o confirmadas; las pendientes no se inventan.</p>
            </div>
          </details>

          {/* Reparto */}
          <div className="flex gap-3">
            <div className="flex-1 bg-[#eaf2ec] rounded-2xl p-3.5 text-center">
              <p className="text-[11px] font-semibold text-[#307139] uppercase tracking-wide">Empresa {pct(d.reparto.pctEmpresa)}</p>
              <p className="text-xl font-extrabold text-[#1F4D27] mt-1">{clp(d.reparto.gananciaNetaEmpresa)}</p>
            </div>
            <div className="flex-1 bg-[#1F4D27] rounded-2xl p-3.5 text-center">
              <p className="text-[11px] font-semibold text-[#cfe6d3] uppercase tracking-wide">Socio {pct(d.reparto.pctSocio)}</p>
              <p className="text-xl font-extrabold text-white mt-1">{clp(d.reparto.gananciaNetaSocio)}</p>
            </div>
          </div>

          {/* Liquidación en efectivo */}
          <div className="bg-white rounded-2xl border border-[#e4e0d4] p-4 space-y-2">
            <p className="text-xs font-semibold text-[#5b6b60] uppercase tracking-wide">Tu liquidación en efectivo</p>
            <p className="text-[11px] text-[#5b6b60]">Modalidad: {MODALIDAD_LABEL[d.liquidacionSocio.modalidad] || d.liquidacionSocio.modalidad}</p>
            <div className="pt-1">
              <Mini label="Ganancia neta (tu 30%)" value={clp(d.reparto.gananciaNetaSocio)} />
              <Mini label="+ Recuperación de tu aporte" value={clp(d.liquidacionSocio.recuperacionSocio)} />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[#e4e0d4]">
              <span className="text-sm font-bold text-[#1F4D27]">A transferir {d.estado === 'provisional' && <span className="text-[11px] font-normal text-[#b5721a]">(estimado)</span>}</span>
              <span className="text-2xl font-extrabold text-[#307139]">{clp(d.liquidacionSocio.transferenciaSocio)}</span>
            </div>
            <p className="text-[11px] text-[#5b6b60]">Solo observas: la empresa aprueba y transfiere. La inversión nunca se descuenta dos veces.</p>
          </div>

          {d.enPerdida && (
            <div className="bg-[#fdf8ef] border border-[#f0e4c8] rounded-xl px-3 py-2.5 text-xs text-[#8a6d2a]">
              El período no deja utilidad: no se reparte nada inexistente.
            </div>
          )}

          {d.advertencias.length > 0 && (
            <div className="space-y-1.5">
              {d.advertencias.map((a, i) => (
                <div key={i} className="flex items-start gap-2 text-[11px] text-[#5b6b60]">
                  <Info size={13} className="mt-0.5 shrink-0 text-[#b5721a]" /><span>{a}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Fila({ label, value, muted, strong, total }: { label: string; value: string; muted?: boolean; strong?: boolean; total?: boolean }) {
  return (
    <div className={`flex items-center justify-between px-4 py-2.5 border-b border-[#f0ece0] last:border-0 ${total ? 'bg-[#eaf2ec]' : ''}`}>
      <span className={`text-sm ${total || strong ? 'font-bold text-[#1F4D27]' : muted ? 'text-[#5b6b60]' : 'text-[#1c2b22]'}`}>{label}</span>
      <span className={`text-sm tabular-nums ${total ? 'font-extrabold text-[#307139]' : strong ? 'font-bold text-[#1F4D27]' : 'text-[#1c2b22]'}`}>{value}</span>
    </div>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span>{label}</span><span className="tabular-nums font-medium text-[#1c2b22]">{value}</span>
    </div>
  )
}

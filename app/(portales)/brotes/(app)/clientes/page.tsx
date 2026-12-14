'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, UserPlus, Users, Repeat, ShieldAlert, Target, ChevronRight } from 'lucide-react'
import { clp, rangoPreset } from '@/lib/brotes/formato'
import PeriodoTabs from '../PeriodoTabs'
import { SeccionHeader, EstadoBadge } from '../_ui'

type PresetKey = 'mes' | 'mes_pasado' | 'anio' | 'todo'

interface FichaCliente {
  cliente: string; tipo: string; origen: string; campana: string | null
  segmento: 'nuevo' | 'historico' | 'recurrente'
  primeraCompra: string | null; compras: number; montoTotal: number
  elegibleSocio: boolean; revisionManual: boolean
}
interface Clientes {
  clientes: FichaCliente[]
  embudo: { oportunidad: number; interesado: number; registrado: number; pedido: number; conversion: number }
  totales: { nuevos: number; historicos: number; recurrentes: number }
}

const SEG_LABEL: Record<string, { txt: string; cls: string }> = {
  nuevo:      { txt: 'Nuevo',      cls: 'bg-[#eaf2ec] text-[#307139]' },
  recurrente: { txt: 'Recurrente', cls: 'bg-[#eef2ff] text-[#4f46e5]' },
  historico:  { txt: 'Histórico',  cls: 'bg-[#f1efe8] text-[#7a7466]' },
}

export default function ClientesPage() {
  const [preset, setPreset] = useState<PresetKey>('mes')
  const [d, setD] = useState<Clientes | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const cargar = useCallback(async (p: PresetKey) => {
    setLoading(true); setErr(null)
    const { desde, hasta } = rangoPreset(p)
    const qs = new URLSearchParams()
    if (desde) qs.set('desde', desde)
    if (hasta) qs.set('hasta', hasta)
    try {
      const r = await fetch(`/api/portal/brotes/clientes?${qs}`, { cache: 'no-store' })
      if (r.status === 403) { setErr('Tu cuenta no tiene acceso al portal del socio.'); setD(null); return }
      if (!r.ok) throw new Error()
      setD(await r.json())
    } catch {
      setErr('No se pudieron cargar los clientes.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { cargar(preset) }, [preset, cargar])

  const hayDatos = d && d.clientes.length > 0

  return (
    <div className="p-4 space-y-5">
      <SeccionHeader
        titulo="Clientes"
        subtitulo="Fichas derivadas de ventas verificadas Brotes."
        estado={hayDatos ? 'real' : undefined}
      />

      <PeriodoTabs value={preset} onChange={setPreset} />

      {loading && <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 text-[#307139] animate-spin" /></div>}
      {err && !loading && <div className="bg-red-50 text-red-700 rounded-xl px-4 py-3 text-sm">{err}</div>}

      {d && !loading && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Tarjeta icon={<UserPlus size={15} />} label="Nuevos" value={d.totales.nuevos} />
            <Tarjeta icon={<Repeat size={15} />} label="Recurrentes" value={d.totales.recurrentes} />
            <Tarjeta icon={<Users size={15} />} label="Históricos" value={d.totales.historicos} />
          </div>

          {/* Embudo simple */}
          <div className="bg-white rounded-2xl border border-[#e4e0d4] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#5b6b60] uppercase tracking-wide">Embudo</p>
              <EstadoBadge estado="real" texto="Derivado de pedidos" />
            </div>
            <Embudo label="Con pedido" value={d.embudo.pedido} max={d.embudo.pedido} />
            <Embudo label="Convertidos (nuevos elegibles)" value={d.embudo.conversion} max={d.embudo.pedido} fuerte />
            <p className="text-[11px] text-[#5b6b60] pt-1">
              Las etapas previas (oportunidad, interesado) se habilitan al conectar la bandeja de conversaciones y la atribución por campaña.
            </p>
          </div>

          {!hayDatos && (
            <div className="bg-[#fdf8ef] border border-[#f0e4c8] rounded-xl px-3 py-2.5 text-xs text-[#8a6d2a]">
              No hay clientes en este período con ventas verificadas de marca Brotes.
            </div>
          )}

          {hayDatos && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#5b6b60] uppercase tracking-wide">Fichas ({d.clientes.length})</p>
              {d.clientes.map((c, i) => {
                const seg = SEG_LABEL[c.segmento]
                return (
                  <div key={i} className="bg-white rounded-2xl border border-[#e4e0d4] p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#1F4D27] truncate">{c.cliente}</p>
                        <p className="text-[11px] text-[#5b6b60] capitalize">{c.tipo} · {c.origen}{c.campana ? ` · ${c.campana}` : ''}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${seg.cls}`}>{seg.txt}</span>
                    </div>
                    <div className="flex items-center justify-between mt-2.5 text-xs">
                      <span className="text-[#5b6b60]">{c.compras} compra{c.compras !== 1 ? 's' : ''}{c.primeraCompra ? ` · desde ${c.primeraCompra}` : ''}</span>
                      <span className="font-bold text-[#1c2b22] tabular-nums">{clp(c.montoTotal)}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      {c.elegibleSocio && <span className="rounded-full bg-[#307139] text-white px-2 py-0.5 text-[10px] font-semibold">Cuenta para tu 30%</span>}
                      {c.revisionManual && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#fdf3e3] text-[#b5721a] px-2 py-0.5 text-[10px] font-semibold">
                          <ShieldAlert size={11} /> Revisar origen
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <Link href="/brotes/conversiones" className="flex items-center justify-between bg-white rounded-2xl border border-[#e4e0d4] px-4 py-3 active:bg-[#f8f5ec]">
            <span className="flex items-center gap-2 text-sm font-semibold text-[#1F4D27]"><Target size={16} className="text-[#307139]" /> Ver conversiones verificadas</span>
            <ChevronRight size={16} className="text-[#5b6b60]" />
          </Link>

          <p className="text-[11px] text-[#5b6b60] text-center">
            Privacidad: los nombres se muestran enmascarados y no se exponen correo, teléfono ni RUT.
          </p>
        </>
      )}
    </div>
  )
}

function Tarjeta({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="bg-white rounded-2xl border border-[#e4e0d4] p-3 text-center">
      <div className="flex items-center justify-center gap-1 text-[#307139]">{icon}</div>
      <p className="text-xl font-extrabold text-[#1F4D27] mt-1">{value}</p>
      <p className="text-[10px] text-[#5b6b60] uppercase tracking-wide">{label}</p>
    </div>
  )
}

function Embudo({ label, value, max, fuerte }: { label: string; value: number; max: number; fuerte?: boolean }) {
  const pctw = max > 0 ? Math.max(6, Math.round((value / max) * 100)) : 6
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="text-[#1c2b22]">{label}</span>
        <span className="font-bold tabular-nums text-[#1F4D27]">{value}</span>
      </div>
      <div className="h-2 rounded-full bg-[#f1efe8] overflow-hidden">
        <div className={`h-full rounded-full ${fuerte ? 'bg-[#307139]' : 'bg-[#9cc3a4]'}`} style={{ width: `${pctw}%` }} />
      </div>
    </div>
  )
}

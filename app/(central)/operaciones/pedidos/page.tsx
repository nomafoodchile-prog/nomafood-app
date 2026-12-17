'use client'

import { useCallback, useEffect, useState } from 'react'
import { Search, Filter, Loader2, RefreshCw, PackageOpen, Trash2, List, CalendarDays, ChevronLeft, ChevronRight, CreditCard, Copy, X, CheckCircle2, FileCheck } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'

interface Pedido {
  id: string
  numero_pedido: string
  estado: string
  estado_entrega: string | null
  total: number
  created_at: string
  fecha_entrega_req: string | null
  mayorista: { nombre: string | null; empresa: string | null } | null
}

const ESTADOS: { key: string; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'pendiente_pago', label: 'Pendiente de pago' },
  { key: 'pagado', label: 'Pagado' },
  { key: 'confirmado', label: 'Confirmado' },
  { key: 'en_preparacion', label: 'En preparación' },
  { key: 'listo_para_despacho', label: 'Listo' },
  { key: 'asignado', label: 'En despacho' },
  { key: 'entregado', label: 'Entregado' },
  { key: 'cancelado', label: 'Cancelado' },
]

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n || 0)
}
function fecha(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString('es-CL') : '—'
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do']
const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function badge(estado: string): { t: string; c: string } {
  const map: Record<string, { t: string; c: string }> = {
    borrador:            { t: 'Borrador',       c: 'bg-gray-100 text-gray-600' },
    pendiente_pago:      { t: 'Pendiente de pago', c: 'bg-orange-100 text-orange-700' },
    confirmado:          { t: 'Confirmado',     c: 'bg-blue-100 text-blue-700' },
    pagado:              { t: 'Pagado',         c: 'bg-green-100 text-green-700' },
    en_preparacion:      { t: 'En preparación', c: 'bg-amber-100 text-amber-700' },
    listo_para_despacho: { t: 'Listo',          c: 'bg-amber-100 text-amber-700' },
    asignado:            { t: 'En despacho',    c: 'bg-blue-100 text-blue-700' },
    entregado:           { t: 'Entregado',      c: 'bg-green-100 text-green-700' },
    cancelado:           { t: 'Cancelado',      c: 'bg-red-100 text-red-700' },
  }
  return map[estado] || { t: estado, c: 'bg-gray-100 text-gray-600' }
}

export default function PedidosPage() {
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [comprobantes, setComprobantes] = useState<Record<string, { url?: string; at?: string }>>({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [vista, setVista] = useState<'lista' | 'calendario'>('lista')
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const [diaSel, setDiaSel] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    const { data } = await supabase
      .from('mayorista_pedidos')
      .select('id, numero_pedido, estado, estado_entrega, total, created_at, fecha_entrega_req, mayorista:mayoristas(nombre, empresa)')
      .order('created_at', { ascending: false })
      .limit(200)
    setPedidos((data as unknown as Pedido[]) || [])
    try {
      const rc = await fetch('/api/central/pedidos/comprobantes')
      if (rc.ok) { const jc = await rc.json(); setComprobantes(jc.comprobantes || {}) }
    } catch { /* sin comprobantes */ }
    setLoading(false)
    setRefreshing(false)
  }, [])

  async function guardarFecha(id: string, valor: string) {
    setPedidos(prev => prev.map(p => p.id === id ? { ...p, fecha_entrega_req: valor || null } : p))
    try {
      await fetch(`/api/central/pedidos/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fecha_entrega_req: valor || null }) })
    } catch { alert('No se pudo guardar la fecha.') }
  }

  const [generando, setGenerando] = useState<string | null>(null)
  const [linkModal, setLinkModal] = useState<{ numero: string; url: string } | null>(null)
  async function generarLink(id: string, numero: string) {
    setGenerando(id)
    try {
      const r = await fetch(`/api/central/pedidos/${id}/pagar`, { method: 'POST' })
      const d = await r.json()
      if (!r.ok || !d.init_point) { alert(d.error || 'No se pudo generar el link.'); setGenerando(null); return }
      setLinkModal({ numero, url: d.init_point })
    } catch { alert('Error de conexión.') }
    setGenerando(null)
  }

  const [confirmando, setConfirmando] = useState<string | null>(null)
  async function confirmarPago(id: string, numero: string) {
    if (!confirm(`¿Confirmar el pago del pedido ${numero}? Se marcará como pagado y se avisará al cliente por correo.`)) return
    setConfirmando(id)
    try {
      const r = await fetch(`/api/central/pedidos/${id}/confirmar-pago`, { method: 'POST' })
      const d = await r.json()
      if (!r.ok || !d.ok) { alert(d.error || 'No se pudo confirmar el pago.'); setConfirmando(null); return }
      await cargar()
    } catch { alert('Error de conexión.') }
    setConfirmando(null)
  }

  const [eliminando, setEliminando] = useState<string | null>(null)
  async function eliminar(id: string, numero: string) {
    if (!confirm(`¿Eliminar el pedido ${numero}? Esta acción no se puede deshacer.`)) return
    setEliminando(id)
    try {
      const r = await fetch(`/api/central/pedidos/${id}`, { method: 'DELETE' })
      if (!r.ok) { const d = await r.json(); alert(d.error || 'No se pudo eliminar.') }
      else setPedidos(prev => prev.filter(p => p.id !== id))
    } catch { alert('Error de conexión.') }
    setEliminando(null)
  }

  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    const ch = supabase.channel('central-pedidos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mayorista_pedidos' }, () => cargar())
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [cargar])

  const filtrados = pedidos.filter(p => {
    const cli = p.mayorista?.empresa || p.mayorista?.nombre || ''
    const matchSearch = !search
      || p.numero_pedido?.toLowerCase().includes(search.toLowerCase())
      || cli.toLowerCase().includes(search.toLowerCase())
    const matchFiltro = filtro === 'todos' || p.estado === filtro
    return matchSearch && matchFiltro
  })

  // Calendario de despachos: por fecha de entrega solicitada (excluye cancelados)
  const porDia = new Map<string, Pedido[]>()
  for (const p of pedidos) {
    if (!p.fecha_entrega_req || p.estado === 'cancelado') continue
    const k = String(p.fecha_entrega_req).slice(0, 10)
    const arr = porDia.get(k) || []; arr.push(p); porDia.set(k, arr)
  }
  const sinFecha = pedidos.filter(p => !p.fecha_entrega_req && !['cancelado', 'entregado'].includes(p.estado))
  const primerDia = new Date(cursor.y, cursor.m, 1)
  const offset = (primerDia.getDay() + 6) % 7
  const diasMes = new Date(cursor.y, cursor.m + 1, 0).getDate()
  const celdas: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: diasMes }, (_, i) => i + 1)]
  const hoyISO = toISO(new Date())
  const pedidosDiaSel = diaSel ? (porDia.get(diaSel) || []) : []
  const mesAnterior = () => setCursor(c => c.m === 0 ? { y: c.y - 1, m: 11 } : { y: c.y, m: c.m - 1 })
  const mesSiguiente = () => setCursor(c => c.m === 11 ? { y: c.y + 1, m: 0 } : { y: c.y, m: c.m + 1 })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1a1a1a]">Pedidos</h1>
          <p className="text-sm text-gray-500 mt-0.5">{filtrados.length} pedidos reales · en vivo</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-gray-100 rounded-lg p-1">
            <button onClick={() => setVista('lista')} className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${vista === 'lista' ? 'bg-white text-[#1F4D27] shadow-sm' : 'text-gray-500'}`}><List size={14} /> Lista</button>
            <button onClick={() => setVista('calendario')} className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${vista === 'calendario' ? 'bg-white text-[#1F4D27] shadow-sm' : 'text-gray-500'}`}><CalendarDays size={14} /> Despachos</button>
          </div>
          <button
            onClick={() => { setRefreshing(true); cargar() }}
            className="flex items-center gap-2 text-sm text-gray-600 border border-gray-200 rounded-lg px-3 py-2 hover:border-[#307139] transition-colors"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            Actualizar
          </button>
        </div>
      </div>

      {vista === 'calendario' && (
        <div className="grid lg:grid-cols-3 gap-4">
          <div className="noma-card lg:col-span-2">
            <div className="flex items-center justify-between mb-4">
              <button onClick={mesAnterior} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"><ChevronLeft size={18} /></button>
              <h2 className="font-bold text-[#1a1a1a] capitalize">{MESES[cursor.m]} {cursor.y}</h2>
              <button onClick={mesSiguiente} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"><ChevronRight size={18} /></button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {DIAS.map(d => <div key={d} className="text-[10px] font-bold text-gray-400 uppercase py-1">{d}</div>)}
              {celdas.map((n, i) => {
                if (n === null) return <div key={i} />
                const iso = toISO(new Date(cursor.y, cursor.m, n))
                const items = porDia.get(iso) || []
                const hayPend = items.some(p => p.estado === 'pendiente_pago')
                const esHoy = iso === hoyISO
                const sel = iso === diaSel
                return (
                  <button key={i} onClick={() => setDiaSel(sel ? null : iso)}
                    className={`aspect-square rounded-lg text-xs flex flex-col items-center justify-center gap-0.5 border transition-all ${sel ? 'border-[#307139] bg-[#F8EDD9]' : esHoy ? 'border-[#1F4D27]/30 bg-[#1F4D27]/5' : 'border-transparent hover:bg-gray-50'}`}>
                    <span className={esHoy ? 'font-bold text-[#1F4D27]' : 'text-gray-600'}>{n}</span>
                    {items.length > 0 && <span className={`text-[9px] font-bold px-1 rounded-full ${hayPend ? 'bg-orange-100 text-orange-700' : 'bg-green-100 text-green-700'}`}>{items.length}</span>}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-4 mt-4 text-[11px] text-gray-400">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" /> Pagado / en curso</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-500" /> Falta pago</span>
            </div>
          </div>
          <div className="noma-card">
            <h3 className="font-bold text-[#1a1a1a] text-sm mb-3">{diaSel ? `Despachos del ${new Date(diaSel + 'T00:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}` : 'Selecciona un día'}</h3>
            {!diaSel ? (
              <p className="text-xs text-gray-400 mb-4">Haz clic en un día para ver qué pedidos se entregan.</p>
            ) : pedidosDiaSel.length === 0 ? (
              <p className="text-xs text-gray-400 mb-4">Sin despachos ese día.</p>
            ) : (
              <div className="space-y-2 mb-4">
                {pedidosDiaSel.map(p => {
                  const e = badge(p.estado)
                  return (
                    <div key={p.id} className="border border-gray-100 rounded-lg p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#1a1a1a]">{p.mayorista?.empresa || p.mayorista?.nombre || '—'}</span>
                        <span className="text-sm font-bold text-[#1a1a1a]">{clp(p.total)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="font-mono text-[10px] text-gray-400">{p.numero_pedido}</span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${e.c}`}>{e.t}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {sinFecha.length > 0 && (
              <div className="border-t border-gray-100 pt-3">
                <p className="text-[11px] font-bold text-gray-400 uppercase mb-1">Sin fecha de entrega ({sinFecha.length})</p>
                <p className="text-[11px] text-gray-400">Estos pedidos no tienen fecha pedida por el cliente. Los ves en la vista Lista.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {vista === 'lista' && (<>
      {/* Filtros */}
      <div className="noma-card !p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por código o cliente..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="noma-input pl-9"
            />
          </div>
          <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1 overflow-x-auto">
            <Filter size={13} className="text-gray-400 flex-shrink-0 ml-1" />
            {ESTADOS.map(s => (
              <button
                key={s.key}
                onClick={() => setFiltro(s.key)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-all ${
                  filtro === s.key ? 'bg-[#307139] text-white' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tabla */}
      <div className="noma-card !p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-100 bg-gray-50/50">
              <tr>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Código</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Cliente</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide hidden md:table-cell">Entrega</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Estado</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Total</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Orden</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <tr><td colSpan={6} className="py-12 text-center"><Loader2 className="w-5 h-5 text-[#1F4D27] animate-spin mx-auto" /></td></tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-400 text-sm">
                    <PackageOpen className="w-8 h-8 text-gray-200 mx-auto mb-2" />
                    No hay pedidos {filtro !== 'todos' ? 'con ese estado' : 'todavía'}.
                  </td>
                </tr>
              ) : (
                filtrados.map(p => {
                  const e = badge(p.estado)
                  const cli = p.mayorista?.empresa || p.mayorista?.nombre || '—'
                  return (
                    <tr key={p.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-mono text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{p.numero_pedido}</span>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#1a1a1a]">{cli}</td>
                      <td className="py-3 px-4 hidden md:table-cell">
                        <input
                          type="date"
                          value={p.fecha_entrega_req ? String(p.fecha_entrega_req).slice(0, 10) : ''}
                          onChange={e => guardarFecha(p.id, e.target.value)}
                          className="text-xs text-gray-600 border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:border-[#307139]"
                          title="Fecha de despacho"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${e.c}`}>{e.t}</span>
                        {comprobantes[p.id]?.url && (
                          <a href={comprobantes[p.id].url} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-green-600 hover:underline" title="Comprobante de pago enviado por el cliente">
                            <FileCheck size={12} /> Ver comprobante
                          </a>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-[#1a1a1a]">{clp(p.total)}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-3">
                          {p.estado === 'pendiente_pago' && (
                            <>
                              <button onClick={() => confirmarPago(p.id, p.numero_pedido)} disabled={confirmando === p.id} title="Marcar como pagado (transferencia recibida)" className="text-xs font-semibold flex items-center gap-1 text-green-600 hover:underline whitespace-nowrap disabled:opacity-50">
                                {confirmando === p.id ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} Confirmar pago
                              </button>
                              <button onClick={() => generarLink(p.id, p.numero_pedido)} disabled={generando === p.id} className="text-xs font-semibold flex items-center gap-1 text-[#009ee3] hover:underline whitespace-nowrap disabled:opacity-50">
                                {generando === p.id ? <Loader2 size={12} className="animate-spin" /> : <CreditCard size={12} />} Link de pago
                              </button>
                            </>
                          )}
                          <a href={`/orden-compra/${p.id}`} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-[#307139] hover:underline whitespace-nowrap">Orden compra ↗</a>
                          {!['pagado', 'en_preparacion', 'listo_para_despacho', 'asignado', 'entregado'].includes(p.estado) && (
                            <button onClick={() => eliminar(p.id, p.numero_pedido)} disabled={eliminando === p.id} title="Eliminar pedido" className="text-gray-300 hover:text-red-500 disabled:opacity-50">
                              {eliminando === p.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>)}

      {/* Modal: link de pago generado */}
      {linkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setLinkModal(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-bold text-[#1a1a1a] flex items-center gap-2"><CreditCard size={16} className="text-[#009ee3]" /> Link de pago</h3>
              <button onClick={() => setLinkModal(null)} className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"><X size={16} /></button>
            </div>
            <p className="text-xs text-gray-500 mb-4">Pedido {linkModal.numero}. Envíale este link al cliente para que pague con tarjeta.</p>
            <div className="bg-gray-50 rounded-xl p-3 text-xs text-gray-700 break-all mb-3">{linkModal.url}</div>
            <button
              onClick={() => navigator.clipboard?.writeText(`Hola! Aquí puedes completar el pago de tu pedido ${linkModal.numero} en Brotes Asiáticos: ${linkModal.url}`)}
              className="w-full flex items-center justify-center gap-2 text-sm font-semibold border border-gray-200 rounded-xl py-2.5 text-gray-600 hover:border-[#307139] mb-2">
              <Copy size={14} /> Copiar mensaje para WhatsApp
            </button>
            <a href={linkModal.url} target="_blank" rel="noopener noreferrer" className="block text-center w-full bg-[#009ee3] hover:bg-[#007ec0] text-white font-semibold py-2.5 rounded-xl">Abrir el link de pago</a>
          </div>
        </div>
      )}
    </div>
  )
}

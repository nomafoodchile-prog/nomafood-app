'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

// ════════════════════════════════════════════════════════════════════════
//  Área Brotes / Socio — vista INTERNA de gerencia dentro de la Central.
//  Espejo del portal del socio + acciones que el socio nunca ve. SOLO roles
//  Central (el layout de la Central ya expulsa a SocioBrotes y otros externos).
//  Look aprobado por Naty (verde #1F4D27/#307139, crema #F8EDD9, oro #C9A24E).
// ════════════════════════════════════════════════════════════════════════

type Rebanada = { etiqueta: string; monto: number; pct: number }
type FilaVendedor = { nombre: string; monto: number; nuevos: number }
type FilaCliente = { cliente: string; persona: string; canal: string; segmento: 'nuevo' | 'historico' | 'recurrente'; monto: number; elegibleSocio: boolean }
type EstadoDed = 'pendiente' | 'no_aplicable' | 'estimado' | 'confirmado'
type LineaDed = { codigo: string; nombre: string; obligatoria: boolean; estado: EstadoDed; montoCLP: number; bloquea: boolean }

type Panel = {
  ok: boolean
  periodo: { desde: string | null; hasta: string | null }
  kpis: {
    ventasVerificadas: { monto: number; cantidad: number }
    clientesNuevos: number
    clientesRecurrentes: number
    inversion: number
    liquidacion: { distribuible: number; gananciaNetaSocio: number; transferencia: number; empresa: number; provisional: boolean; enPerdida: boolean }
  }
  acuerdo: { pctSocio: number; modalidad: string; vigenteDesde: string; hayAcuerdoCargado: boolean }
  porPersona: Rebanada[]
  porCanal: Rebanada[]
  vendedores: FilaVendedor[]
  clientes: FilaCliente[]
  deducciones: { lineas: LineaDed[]; provisional: boolean; completa: boolean }
  atribucion: { habilitada: boolean; montoAtribuido: number; montoOrganico: number }
}

const CLP = (n: number) => '$' + Math.round(n || 0).toLocaleString('es-CL')
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const PCT_CODES = ['comision_mp', 'comision_pasarela']  // valor = fracción sobre ventas

const COLOR_PERSONA: Record<string, string> = {
  Alfonso: '#307139', Vicente: '#C9A24E', Naty: '#B4654A', Orgánico: '#8C9A86',
}
const COLOR_FALLBACK = ['#6B8FB4', '#9A6FB0', '#C98A4E', '#5BA3A0']
function colorDe(etiqueta: string, i: number): string {
  return COLOR_PERSONA[etiqueta] || COLOR_FALLBACK[i % COLOR_FALLBACK.length]
}

function rangoMes(anio: number, mes0: number): { desde: string; hasta: string } {
  const pad = (n: number) => String(n).padStart(2, '0')
  const fin = new Date(anio, mes0 + 1, 0).getDate()
  return { desde: `${anio}-${pad(mes0 + 1)}-01`, hasta: `${anio}-${pad(mes0 + 1)}-${pad(fin)}` }
}

function Badge({ children, bg, color }: { children: React.ReactNode; bg: string; color: string }) {
  return <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full" style={{ background: bg, color }}>{children}</span>
}

function badgeDeduccion(estado: EstadoDed) {
  switch (estado) {
    case 'confirmado': return <Badge bg="#DCEADF" color="#1F4D27">Confirmado</Badge>
    case 'estimado': return <Badge bg="#FDF6E6" color="#8A6D1F">Estimado</Badge>
    case 'no_aplicable': return <Badge bg="#EEE8DC" color="#6B625A">No aplica</Badge>
    default: return <Badge bg="#F5E3DE" color="#9A4A32">Pendiente</Badge>
  }
}

type Aviso = { tipo: 'ok' | 'error' | 'info'; texto: string } | null

export default function AreaBrotesSocioPage() {
  const hoy = new Date()
  const [anio, setAnio] = useState(hoy.getFullYear())
  const [mes0, setMes0] = useState(hoy.getMonth())
  const [panel, setPanel] = useState<Panel | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [busy, setBusy] = useState(false)
  const [editDed, setEditDed] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ estado: EstadoDed; valor: string }>({ estado: 'confirmado', valor: '' })

  const { desde, hasta } = useMemo(() => rangoMes(anio, mes0), [anio, mes0])

  const cargar = useCallback(async () => {
    setCargando(true); setError(null)
    try {
      const r = await fetch(`/api/central/brotes/panel?desde=${desde}&hasta=${hasta}`)
      if (!r.ok) throw new Error(r.status === 403 ? 'Sin permiso para esta sección.' : 'No se pudo cargar el panel.')
      setPanel(await r.json())
    } catch (e) { setError((e as Error).message) }
    finally { setCargando(false) }
  }, [desde, hasta])

  useEffect(() => { cargar() }, [cargar])

  // Opciones de mes: últimos 12
  const opcionesMes = useMemo(() => {
    const out: { anio: number; mes0: number; label: string }[] = []
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), 1)
    for (let i = 0; i < 12; i++) {
      out.push({ anio: d.getFullYear(), mes0: d.getMonth(), label: `${MESES[d.getMonth()]} ${d.getFullYear()}` })
      d.setMonth(d.getMonth() - 1)
    }
    return out
  }, [])

  const donut = useMemo(() => {
    if (!panel) return ''
    const segs = panel.porPersona.filter(s => s.monto > 0)
    const total = segs.reduce((a, s) => a + s.monto, 0) || 1
    let acc = 0
    const partes = segs.map((s, i) => {
      const ini = (acc / total) * 100; acc += s.monto; const fin = (acc / total) * 100
      return `${colorDe(s.etiqueta, i)} ${ini}% ${fin}%`
    })
    return partes.length ? `conic-gradient(${partes.join(',')})` : 'conic-gradient(#e6ddc8 0 100%)'
  }, [panel])

  // ── Manejo de respuestas de escritura (incluye el caso "tablas por aplicar") ─
  async function manejar(r: Response, okTexto: string, onOk?: () => void) {
    let d: Record<string, unknown> = {}
    try { d = await r.json() } catch { /* sin cuerpo */ }
    if (!r.ok) { setAviso({ tipo: 'error', texto: String(d.error || 'No se pudo completar la acción.') }); return }
    if (d.pendienteMigracion) { setAviso({ tipo: 'info', texto: String(d.mensaje || 'Acción pendiente de habilitar.') }); return }
    setAviso({ tipo: 'ok', texto: String(d.mensaje || okTexto) })
    onOk?.()
    await cargar()
  }

  async function guardarDeduccion(codigo: string) {
    setBusy(true); setAviso(null)
    try {
      const payload: Record<string, unknown> = { tipo: codigo, estado: draft.estado, desde, hasta }
      if (draft.estado === 'estimado' || draft.estado === 'confirmado') {
        const v = Number(draft.valor)
        if (!isFinite(v) || v < 0) { setAviso({ tipo: 'error', texto: 'Ingresa un valor válido (≥ 0).' }); setBusy(false); return }
        payload.valor = v
      }
      const r = await fetch('/api/central/brotes/deduccion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      await manejar(r, 'Deducción actualizada.', () => setEditDed(null))
    } catch { setAviso({ tipo: 'error', texto: 'Error de red.' }) }
    finally { setBusy(false) }
  }

  async function accionLiquidacion(accion: 'aprobar' | 'rechazar') {
    const txt = accion === 'aprobar'
      ? '¿Aprobar la liquidación del período? Esto la marca como aprobada (no paga todavía).'
      : '¿Rechazar la liquidación del período?'
    if (!window.confirm(txt)) return
    setBusy(true); setAviso(null)
    try {
      const r = await fetch('/api/central/brotes/liquidacion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accion, desde, hasta }) })
      await manejar(r, accion === 'aprobar' ? 'Liquidación aprobada.' : 'Liquidación rechazada.')
    } catch { setAviso({ tipo: 'error', texto: 'Error de red.' }) }
    finally { setBusy(false) }
  }

  async function aprobarPresupuesto() {
    if (!window.confirm('¿Aprobar los gastos de pauta pendientes del período? Solo los aprobados entran al reparto 70/30.')) return
    setBusy(true); setAviso(null)
    try {
      const r = await fetch('/api/central/brotes/presupuesto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ desde, hasta }) })
      await manejar(r, 'Presupuesto actualizado.')
    } catch { setAviso({ tipo: 'error', texto: 'Error de red.' }) }
    finally { setBusy(false) }
  }

  const avisoBg = aviso?.tipo === 'ok' ? { bg: '#DCEADF', bd: '#A9CDB3', fg: '#1F4D27' }
    : aviso?.tipo === 'error' ? { bg: '#FBEFEA', bd: '#E3B7A9', fg: '#9A4A32' }
    : { bg: '#FDF1DD', bd: '#EFD9A8', fg: '#8A6D1F' }

  return (
    <div className="max-w-[1180px] mx-auto">
      {/* Encabezado */}
      <div className="flex flex-wrap gap-3 items-end justify-between mb-5">
        <div>
          <div className="text-[13px] font-semibold text-[#8A7F6F] mb-1">Central ▸ Brotes ▸ Socio digital</div>
          <h1 className="text-[30px] font-extrabold text-[#1F4D27] leading-tight">Área Brotes / Socio</h1>
          <div className="text-[14px] text-[#6B625A] mt-1">Atribución de clientes, inversión y reparto 70 / 30 con el socio digital</div>
        </div>
        <div className="flex gap-2.5 items-center">
          <Badge bg="#DCEADF" color="#1F4D27">Datos reales</Badge>
          <select
            value={`${anio}-${mes0}`}
            onChange={e => { const [a, m] = e.target.value.split('-').map(Number); setAnio(a); setMes0(m) }}
            className="bg-[#FFFDF7] border border-[#D9CBA9] rounded-xl px-4 py-2.5 font-bold text-[14px] text-[#1F4D27] cursor-pointer"
          >
            {opcionesMes.map(o => <option key={`${o.anio}-${o.mes0}`} value={`${o.anio}-${o.mes0}`}>{o.label}</option>)}
          </select>
        </div>
      </div>

      {aviso && (
        <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl mb-4 text-[14px]" style={{ background: avisoBg.bg, border: `1px solid ${avisoBg.bd}`, color: avisoBg.fg }}>
          <span>{aviso.texto}</span>
          <button onClick={() => setAviso(null)} className="font-bold opacity-60 hover:opacity-100" aria-label="Cerrar aviso">✕</button>
        </div>
      )}

      {error && <div className="p-5 text-[#9A4A32] bg-[#FBEFEA] border border-[#E3B7A9] rounded-2xl mb-4">{error}</div>}
      {cargando && !panel && <div className="text-[#6B625A] py-10 text-center">Cargando panel…</div>}

      {panel && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            <KPI titulo="Ventas Brotes del mes" valor={CLP(panel.kpis.ventasVerificadas.monto)} sub={`${panel.kpis.ventasVerificadas.cantidad} ventas verificadas`} />
            <KPI titulo="Clientes nuevos" valor={String(panel.kpis.clientesNuevos)} sub="cuentan para el 30% del socio" />
            <KPI titulo="Inversión en pauta" valor={CLP(panel.kpis.inversion)} sub="70% empresa · 30% socio" />
            <div className="rounded-2xl p-[18px] border" style={{ background: '#FDF6E6', borderColor: '#E4CF9A' }}>
              <div className="text-[13px] font-semibold text-[#8A6D1F]">Liquidación al socio</div>
              <div className="text-[27px] font-extrabold text-[#8A6D1F] mt-1.5">{CLP(panel.kpis.liquidacion.transferencia)}</div>
              <div className="mt-1.5">{panel.kpis.liquidacion.provisional ? <Badge bg="#F3E3BD" color="#8A6D1F">Provisional</Badge> : <Badge bg="#DCEADF" color="#1F4D27">Lista</Badge>}</div>
            </div>
          </div>

          {/* Torta + Canales */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-4 mb-5">
            <div className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-5">
              <h3 className="text-[16px] font-bold text-[#1F4D27]">¿De dónde vinieron los clientes?</h3>
              <div className="text-[13px] text-[#6B625A] mt-0.5 mb-4">Origen atribuido {panel.atribucion.habilitada ? 'automáticamente' : '· atribución automática por habilitar'}</div>
              <div className="flex items-center gap-6 flex-wrap">
                <div className="w-[150px] h-[150px] rounded-full flex-none flex items-center justify-center" style={{ background: donut }}>
                  <div className="w-[88px] h-[88px] rounded-full bg-[#FFFDF7] flex flex-col items-center justify-center">
                    <div className="font-extrabold text-[20px] text-[#1F4D27]">{panel.kpis.ventasVerificadas.monto > 0 ? '100%' : '—'}</div>
                    <div className="text-[10px] text-[#8A7F6F]">del período</div>
                  </div>
                </div>
                <div className="flex-1 min-w-[150px] flex flex-col gap-2">
                  {panel.porPersona.filter(s => s.monto > 0).map((s, i) => (
                    <div key={s.etiqueta} className="flex items-center gap-2 text-[13px]">
                      <span className="w-[11px] h-[11px] rounded-[3px] flex-none" style={{ background: colorDe(s.etiqueta, i) }} />
                      <b className="flex-1">{s.etiqueta}</b>
                      <span className="text-[#6B625A]">{s.pct}% · {CLP(s.monto)}</span>
                    </div>
                  ))}
                  {panel.porPersona.filter(s => s.monto > 0).length === 0 && <div className="text-[13px] text-[#8A7F6F]">Sin ventas en el período.</div>}
                </div>
              </div>
            </div>

            <div className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-5">
              <h3 className="text-[16px] font-bold text-[#1F4D27]">Canales que trajeron la venta</h3>
              <div className="text-[13px] text-[#6B625A] mt-0.5 mb-4">Por plataforma · enlaces UTM + GA4</div>
              <div className="flex flex-col gap-3">
                {panel.porCanal.filter(c => c.monto > 0).map((c, i) => (
                  <div key={c.etiqueta}>
                    <div className="flex justify-between text-[13px] mb-1.5"><b>{c.etiqueta}</b><span className="text-[#6B625A]">{CLP(c.monto)} · {c.pct}%</span></div>
                    <div className="h-[9px] rounded-full bg-[#EEE4CF]"><div className="h-[9px] rounded-full" style={{ width: `${c.pct}%`, background: colorDe(c.etiqueta, i) }} /></div>
                  </div>
                ))}
                {panel.porCanal.filter(c => c.monto > 0).length === 0 && <div className="text-[13px] text-[#8A7F6F]">Sin ventas en el período.</div>}
              </div>
            </div>
          </div>

          {!panel.atribucion.habilitada && panel.kpis.ventasVerificadas.monto > 0 && (
            <div className="rounded-2xl p-3.5 bg-[#FDF1DD] border border-[#EFD9A8] text-[13px] text-[#8A6D1F] mb-5 leading-relaxed">
              ⓘ La atribución automática por persona/canal se activa con el <b>motor de origen (siguiente paso)</b>. Por ahora, las ventas sin origen demostrable se agrupan como “Orgánico / Directo”.
            </div>
          )}

          {/* Ranking de vendedores */}
          <h3 className="text-[16px] font-bold text-[#1F4D27] mb-3">Ranking de vendedores</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            {panel.vendedores.length === 0 && <div className="text-[13px] text-[#8A7F6F] bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-[18px]">Aún no hay ventas atribuidas a un vendedor (se activa con el motor de origen).</div>}
            {panel.vendedores.slice(0, 3).map((v, i) => (
              <div key={v.nombre} className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-[18px] flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full text-white font-extrabold flex items-center justify-center flex-none" style={{ background: colorDe(v.nombre, i) }}>{i + 1}</div>
                <div className="flex-1 min-w-0"><div className="font-bold text-[15px] truncate">{v.nombre}</div><div className="text-[12px] text-[#6B625A]">atribución de origen</div></div>
                <div className="text-right"><div className="font-extrabold text-[#1F4D27]">{CLP(v.monto)}</div><div className="text-[12px] text-[#307139] font-semibold">{v.nuevos} nuevos</div></div>
              </div>
            ))}
          </div>

          {/* Tabla de clientes */}
          <div className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-0 overflow-hidden mb-6">
            <div className="p-[18px] pb-2.5"><h3 className="text-[16px] font-bold text-[#1F4D27]">Clientes del mes</h3><div className="text-[13px] text-[#6B625A] mt-0.5">Vista interna · nombres completos (el socio ve su versión protegida)</div></div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead><tr className="bg-[#F4ECD9] text-[#6B5F4C] text-left">
                  <th className="p-3.5 text-[13px]">Cliente</th><th className="p-3.5 text-[13px]">Origen</th><th className="p-3.5 text-[13px]">Canal</th><th className="p-3.5 text-[13px]">Tipo</th><th className="p-3.5 text-[13px] text-right">Compró</th><th className="p-3.5 text-[13px] text-center">Para el 30%</th>
                </tr></thead>
                <tbody>
                  {panel.clientes.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-[#8A7F6F] text-[14px]">Sin clientes con compras en el período.</td></tr>}
                  {panel.clientes.slice(0, 15).map((c, idx) => (
                    <tr key={idx} className="border-t border-[#EFE6D3]">
                      <td className="p-3.5 text-[14px]"><b>{c.cliente}</b></td>
                      <td className="p-3.5 text-[14px]">{c.persona}</td>
                      <td className="p-3.5 text-[14px]">{c.canal}</td>
                      <td className="p-3.5 text-[14px]">{c.segmento === 'nuevo' ? <Badge bg="#DCEADF" color="#1F4D27">Nuevo</Badge> : c.segmento === 'recurrente' ? <Badge bg="#F0E6D0" color="#8A6D1F">Recurrente</Badge> : <Badge bg="#EEE8DC" color="#6B625A">Histórico</Badge>}</td>
                      <td className="p-3.5 text-[14px] text-right font-semibold">{CLP(c.monto)}</td>
                      <td className="p-3.5 text-[14px] text-center">{c.elegibleSocio ? <span className="text-[#307139] font-bold">Sí</span> : <span className="text-[#A89B86]">No</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Acciones de gerencia */}
          <div className="flex items-center gap-2.5 mb-3 flex-wrap">
            <h2 className="text-[19px] font-extrabold text-[#1F4D27]">Acciones de gerencia</h2>
            <Badge bg="#1F4D27" color="#EADFCA">Solo tú · el socio no las ve</Badge>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-4">
            {/* Liquidación */}
            <div className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-5">
              <div className="flex justify-between items-start gap-3">
                <div><h3 className="text-[16px] font-bold text-[#1F4D27]">Liquidación del período</h3><div className="text-[13px] text-[#6B625A] mt-0.5">Reparto del {Math.round(panel.acuerdo.pctSocio * 100)}% al socio</div></div>
                {panel.kpis.liquidacion.provisional ? <Badge bg="#F3E3BD" color="#8A6D1F">Provisional</Badge> : <Badge bg="#DCEADF" color="#1F4D27">Lista</Badge>}
              </div>
              <div className="mt-4 flex flex-col gap-2.5 text-[14px]">
                <div className="flex justify-between"><span className="text-[#6B625A]">Base distribuible (ganancia + inversión)</span><b>{CLP(panel.kpis.liquidacion.distribuible)}</b></div>
                <div className="flex justify-between"><span className="text-[#6B625A]">{Math.round(panel.acuerdo.pctSocio * 100)}% del socio</span><b className="text-[#8A6D1F]">{CLP(panel.kpis.liquidacion.gananciaNetaSocio)}</b></div>
                <div className="flex justify-between"><span className="text-[#6B625A]">{Math.round((1 - panel.acuerdo.pctSocio) * 100)}% empresa</span><b>{CLP(panel.kpis.liquidacion.empresa)}</b></div>
              </div>
              {panel.kpis.liquidacion.provisional && (
                <div className="mt-4 p-3.5 bg-[#FDF1DD] border border-[#EFD9A8] rounded-xl text-[13px] text-[#8A6D1F] leading-relaxed">
                  ⚠ No se puede aprobar ni pagar hasta confirmar las deducciones obligatorias. Mientras tanto el monto es una estimación.
                </div>
              )}
              <div className="mt-4 flex gap-2.5 flex-wrap">
                <button
                  onClick={() => accionLiquidacion('aprobar')}
                  disabled={busy || panel.kpis.liquidacion.provisional}
                  className="text-[14px] font-semibold rounded-xl px-[18px] py-2.5 disabled:cursor-not-allowed"
                  style={panel.kpis.liquidacion.provisional ? { background: '#CFC4AD', color: '#7A7060' } : { background: '#307139', color: '#fff' }}
                  title={panel.kpis.liquidacion.provisional ? 'Confirma las deducciones obligatorias para habilitar' : 'Marcar la liquidación como aprobada'}
                >Aprobar liquidación</button>
                <button
                  onClick={() => accionLiquidacion('rechazar')}
                  disabled={busy}
                  className="text-[14px] font-semibold rounded-xl px-[18px] py-2.5 border disabled:opacity-50"
                  style={{ background: '#fff', color: '#B4654A', borderColor: '#E3B7A9' }}
                >Rechazar</button>
              </div>
            </div>

            {/* Deducciones + Inversión */}
            <div className="flex flex-col gap-4">
              <div className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-5">
                <h3 className="text-[16px] font-bold text-[#1F4D27]">Deducciones</h3>
                <div className="text-[13px] text-[#6B625A] mt-0.5 mb-3.5">Lo desconocido nunca se asume en $0</div>
                <div className="flex flex-col gap-2.5 text-[14px]">
                  {panel.deducciones.lineas.filter(l => l.obligatoria || l.estado !== 'pendiente').map(l => (
                    <div key={l.codigo}>
                      <div className="flex justify-between items-center gap-2">
                        <span className="flex-1 min-w-0">{l.nombre}{l.obligatoria && <span className="text-[#B4654A] ml-1" title="Obligatoria">*</span>}</span>
                        <span className="flex items-center gap-2">
                          {l.montoCLP > 0 && <span className="text-[#6B625A] text-[13px]">{CLP(l.montoCLP)}</span>}
                          {badgeDeduccion(l.estado)}
                          <button
                            onClick={() => { setEditDed(editDed === l.codigo ? null : l.codigo); setDraft({ estado: l.estado === 'pendiente' ? 'confirmado' : l.estado, valor: '' }) }}
                            className="text-[12px] font-semibold text-[#307139] hover:underline"
                          >{editDed === l.codigo ? 'Cerrar' : 'Editar'}</button>
                        </span>
                      </div>
                      {editDed === l.codigo && (
                        <div className="mt-2 mb-1 p-3 bg-[#F8F2E3] border border-[#E6DAC0] rounded-xl flex flex-col gap-2">
                          <div className="flex gap-2 flex-wrap items-center">
                            <select value={draft.estado} onChange={e => setDraft(d => ({ ...d, estado: e.target.value as EstadoDed }))} className="text-[13px] border border-[#D9CBA9] rounded-lg px-2 py-1.5 bg-white">
                              <option value="confirmado">Confirmado</option>
                              <option value="estimado">Estimado</option>
                              <option value="no_aplicable">No aplica</option>
                              <option value="pendiente">Pendiente</option>
                            </select>
                            {(draft.estado === 'estimado' || draft.estado === 'confirmado') && (
                              <input
                                type="number" min="0" step="any" value={draft.valor}
                                onChange={e => setDraft(d => ({ ...d, valor: e.target.value }))}
                                placeholder={PCT_CODES.includes(l.codigo) ? 'Fracción (0.0349 = 3,49%)' : 'Monto en $'}
                                className="text-[13px] border border-[#D9CBA9] rounded-lg px-2 py-1.5 bg-white w-[180px]"
                              />
                            )}
                            <button onClick={() => guardarDeduccion(l.codigo)} disabled={busy} className="text-[13px] font-semibold rounded-lg px-3 py-1.5 bg-[#307139] text-white disabled:opacity-50">Guardar</button>
                          </div>
                          <div className="text-[11px] text-[#8A7F6F]">
                            {PCT_CODES.includes(l.codigo) ? 'Este cargo se calcula como fracción sobre las ventas elegibles.' : 'Monto total del período en pesos.'} El valor desconocido queda “pendiente”, nunca en $0.
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-5">
                <h3 className="text-[16px] font-bold text-[#1F4D27]">Inversión / Presupuesto</h3>
                <div className="text-[13px] text-[#6B625A] mt-0.5 mb-3.5">Pauta del período (gastos aprobados)</div>
                <div className="flex justify-between items-center gap-3 flex-wrap">
                  <div className="font-extrabold text-[22px] text-[#1F4D27]">{CLP(panel.kpis.inversion)}</div>
                  <button onClick={aprobarPresupuesto} disabled={busy} className="text-[14px] font-semibold rounded-xl px-[18px] py-2.5 bg-[#307139] text-white disabled:opacity-50">Aprobar presupuesto</button>
                </div>
              </div>
            </div>
          </div>

          <div className="h-10" />
        </>
      )}
    </div>
  )
}

function KPI({ titulo, valor, sub }: { titulo: string; valor: string; sub: string }) {
  return (
    <div className="bg-[#FFFDF7] border border-[#ECE2CF] rounded-2xl p-[18px]">
      <div className="text-[13px] text-[#6B625A] font-semibold">{titulo}</div>
      <div className="text-[27px] font-extrabold text-[#1F4D27] mt-1.5">{valor}</div>
      <div className="text-[12px] text-[#6B625A] mt-1">{sub}</div>
    </div>
  )
}

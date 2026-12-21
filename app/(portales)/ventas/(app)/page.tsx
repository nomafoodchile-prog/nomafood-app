'use client'
import Link from 'next/link'
import { CalendarPlus, MapPinned, Phone, UserPlus, BookOpen, ShoppingCart, AlertTriangle, ChevronRight } from 'lucide-react'
import { useYo } from '../_c/Sesion'
import { Caja, Chip, Estado, Titulo, useDatos, Vacio } from '../_c/ui'
import { AGENDA, clp, dia, hora, META, TIPO, ymd } from '@/lib/ventas/textos'

export default function Inicio() {
  const { yo } = useYo(), d = useDatos('ven_panel', {}, 60), p = d.data
  const Dato = ({ n, t, a, rojo }: { n: React.ReactNode; t: string; a: string; rojo?: boolean }) => <Link href={a} className="rounded-2xl border border-[#E4E1D6] bg-white p-3 active:bg-[#F1F5EE]"><b className={`block text-xl tabular-nums ${rojo ? 'text-[#9B2C1C]' : 'text-[#143026]'}`}>{n}</b><span className="text-xs leading-tight text-[#6B6D64]">{t}</span></Link>
  return <>
    <h1 className="text-2xl font-bold text-[#143026]">Hola, {yo.nombre.split(' ')[0]}</h1>
    <p className="mb-4 text-sm text-[#6B6D64]">{dia(new Date())}{yo.zonas.length > 0 && ` · ${yo.zonas.map(z => z.nombre).join(', ')}`}</p>
    <Estado d={d} />
    {p && <>
      <div className="grid grid-cols-3 gap-2">
        {([['/ventas/registro', 'Registrar cliente', UserPlus], ['/ventas/clientes?para=visita', 'Iniciar visita', MapPinned], ['/ventas/clientes?para=agenda', 'Agendar visita', CalendarPlus], ['/ventas/clientes?para=llamada', 'Registrar llamada', Phone], ['/ventas/catalogo', 'Consultar catálogo', BookOpen], ['/ventas/clientes?para=pedido', 'Crear pedido', ShoppingCart]] as const).map(([h, t, I]) =>
          <Link key={h} href={h} className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#1F4D27] p-2 text-center text-xs font-semibold leading-tight text-white active:bg-[#143026]"><I size={22} />{t}</Link>)}
      </div>
      <Titulo>Mis prioridades de hoy</Titulo>
      {p.prioridades.length === 0 ? <Vacio>No tienes alertas pendientes.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">
        {p.prioridades.map((a: any) => <Link key={a.id} href={`/ventas/cliente?id=${a.cliente_id}`} className="flex min-h-[60px] items-center gap-3 px-4 py-3">
          <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.prioridad === 1 ? 'bg-[#C0392B]' : a.prioridad === 2 ? 'bg-[#E0A100]' : 'bg-[#6E8FAA]'}`} />
          <span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{a.nombre_comercial}</b><span className="text-sm text-[#6B6D64]">{a.titulo} · {a.detalle}</span></span><ChevronRight size={18} className="text-[#A5A69C]" /></Link>)}
      </Caja>}
      <Titulo extra={<Link href="/ventas/agenda" className="py-2 text-sm font-semibold text-[#1F4D27]">Ver agenda</Link>}>Agenda de hoy</Titulo>
      {p.agenda.length === 0 ? <Vacio>No hay visitas para hoy.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">
        {p.agenda.map((a: any) => { const v = a.estado === 'programada' && new Date(a.programada_para).getTime() < Date.now() - 36e5
          return <Link key={a.id} href={`/ventas/agenda?id=${a.id}&dia=${ymd(new Date(a.programada_para))}`} className="flex min-h-[60px] items-center gap-3 px-4 py-3"><span className="w-14 text-sm font-bold tabular-nums">{ymd(new Date(a.programada_para)) === ymd(new Date()) ? hora(a.programada_para) : dia(a.programada_para).split(',').pop()}</span><span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{a.nombre_comercial}</b><span className="text-sm text-[#6B6D64]">{TIPO[a.tipo]}</span></span><Chip t={AGENDA[v ? 'vencida' : a.estado]} /></Link> })}
      </Caja>}
      <Titulo>Mi cartera</Titulo>
      <div className="grid grid-cols-3 gap-2">
        <Dato n={p.sin_comprar} t="Sin comprar a tiempo" a="/ventas/clientes?actividad=atrasado" rojo={p.sin_comprar > 0} />
        <Dato n={p.en_riesgo} t="En riesgo de pérdida" a="/ventas/clientes?actividad=por_perder" rojo={p.en_riesgo > 0} />
        <Dato n={p.nuevos} t="Nuevos este mes" a="/ventas/clientes" />
        <Dato n={p.oportunidades} t="Oportunidades" a="/ventas/clientes?actividad=sin_compra" />
        <Dato n={p.cotizaciones} t="Cotizaciones pendientes" a="/ventas/clientes?oportunidad=cotizacion_enviada" />
        <Dato n={p.seguimientos} t="Próximos seguimientos" a="/ventas/agenda" />
        <Dato n={p.realizadas_hoy} t="Realizadas hoy" a="/ventas/agenda" />
        <Dato n={p.vencidas} t="Visitas vencidas" a="/ventas/alertas" rojo={p.vencidas > 0} />
        <Dato n={p.pedidos_activos} t="Pedidos activos" a="/ventas/pedidos?estado=activos" />
      </div>
      {p.incidencias > 0 && <Link href="/ventas/pedidos?estado=incidencia" className="mt-3 flex min-h-[52px] items-center gap-3 rounded-2xl bg-[#FBE3DF] px-4 text-sm font-semibold text-[#9B2C1C]"><AlertTriangle size={19} />{p.incidencias} entrega(s) con incidencia</Link>}
      <Titulo>Este mes</Titulo>
      <Caja><p className="text-sm text-[#6B6D64]">Ventas netas de tu cartera</p><p className="text-2xl font-bold tabular-nums text-[#143026]">{clp(p.ventas_mes)}</p>
        {p.metas.length === 0 ? <p className="mt-2 text-sm text-[#6B6D64]">Aún no tienes metas asignadas para este mes.</p> : p.metas.map((m: any) => { const x = Math.min(100, Math.round(m.avance / m.objetivo * 100)), f = (n: number) => m.tipo === 'ventas' ? clp(n) : n
          return <div key={m.tipo} className="mt-4"><div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold">{META[m.tipo]}</span><span className="tabular-nums text-[#6B6D64]">{f(m.avance)} de {f(m.objetivo)}</span></div><div role="progressbar" aria-label={META[m.tipo]} aria-valuenow={x} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-full bg-[#E9E7DC]"><div className="h-full rounded-full bg-[#307139]" style={{ width: `${x}%` }} /></div></div> })}
      </Caja></>}
  </>
}

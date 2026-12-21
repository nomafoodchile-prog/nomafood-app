'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { clp, dia, hora, PEDIDO } from '@/lib/ventas/textos'
import { Aviso, boton2, Cabecera, Caja, Chip, Estado, Titulo, useDatos } from '../../_c/ui'

const PASOS = ['pendiente_confirmacion', 'confirmado', 'en_preparacion', 'preparado', 'despachado', 'en_ruta', 'entregado']
const legible = (s: string) => { const t = s.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }
export default function Pedido() {
  const d = useDatos('ven_pedido', { p_id: useSearchParams().get('id') }, 30), p = d.data
  if (!p) return <><Cabecera titulo="Pedido" volver="/ventas/pedidos" /><Estado d={d} /></>
  const i = PASOS.indexOf(p.estado)
  return <><Cabecera titulo={p.numero_pedido} sub={`${p.nombre_comercial} · ${dia(p.created_at)}`} volver="/ventas/pedidos" /><Estado d={d} />
    <Caja><div className="flex items-center justify-between"><Chip t={PEDIDO[p.estado]} />{p.fecha_entrega_req && <span className="text-sm text-[#6B6D64]">Entrega estimada: {dia(p.fecha_entrega_req + 'T12:00:00')}</span>}</div>{i >= 0 && <div className="mt-4 flex gap-1" role="img" aria-label={`Paso ${i + 1} de ${PASOS.length}: ${PEDIDO[p.estado][0]}`}>{PASOS.map((x, n) => <i key={x} className={`h-2 flex-1 rounded-full ${n <= i ? 'bg-[#307139]' : 'bg-[#E9E7DC]'}`} />)}</div>}</Caja>
    {p.incidencias.map((x: any, n: number) => <div key={n} className="mt-3"><Aviso>{legible(x.tipo)}{x.comentario && `: ${x.comentario}`} ({x.estado === 'resuelta' ? 'resuelta' : 'en gestión por la Central'})</Aviso></div>)}
    <Titulo>Productos</Titulo><Caja><ul className="divide-y divide-[#EFEDE4] text-sm">{p.items.map((x: any, n: number) => <li key={n} className="flex justify-between gap-3 py-2"><span>{Number(x.cantidad)} × {x.nombre}</span><span className="tabular-nums">{clp(x.cantidad * x.precio)}</span></li>)}{([['Neto', p.neto], ['IVA', p.iva], ['Despacho', p.total - p.neto - p.iva], ['Total', p.total]] as const).filter(x => x[0] !== 'Despacho' || x[1] > 0).map(([t, v]) => <li key={t} className="flex justify-between py-2 font-semibold"><span>{t}</span><span className="tabular-nums">{clp(v)}</span></li>)}</ul>{p.notas && <p className="mt-2 text-sm text-[#6B6D64]">{p.notas}</p>}</Caja>
    {p.historial.length > 0 && <><Titulo>Actualizaciones</Titulo><Caja><ul className="space-y-2 text-sm">{p.historial.map((h: any, n: number) => <li key={n} className="flex justify-between"><b>{legible(h.estado)}</b>{h.at && <span className="text-[#6B6D64]">{dia(h.at)} {hora(h.at)}</span>}</li>)}</ul></Caja></>}
    <p className="my-4 text-xs text-[#6B6D64]">Los estados los actualiza la Central y el equipo de despacho.</p><Link className={boton2} href={`/ventas/cliente?id=${p.cliente_id}`}>Ver cliente</Link></>
}

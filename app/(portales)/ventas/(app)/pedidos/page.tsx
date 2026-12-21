'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { clp, dia, PEDIDO } from '@/lib/ventas/textos'
import { boton2, Cabecera, Caja, Chip, Estado, useDatos, Vacio } from '../../_c/ui'

export default function Pedidos() {
  const sp = useSearchParams(), [e, setE] = useState(sp.get('estado') || ''), [n, setN] = useState(30), d = useDatos<any[]>('ven_pedidos_lista', { p_estado: e || null, p_limite: n }, 45)
  return <><Cabecera titulo="Pedidos" sub="De los clientes de tu cartera" />
    <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">{[['', 'Todos'], ['activos', 'Activos'], ['en_ruta', 'En ruta'], ['entregado', 'Entregados'], ['incidencia', 'Con incidencia'], ['cancelado', 'Cancelados']].map(([v, t]) => <button key={v} aria-pressed={e === v} onClick={() => setE(v)} className={`min-h-[44px] shrink-0 rounded-full border px-4 text-sm font-semibold ${e === v ? 'border-[#1F4D27] bg-[#1F4D27] text-white' : 'border-[#D5D2C5] bg-white'}`}>{t}</button>)}</div>
    <Estado d={d} />{d.data && (d.data.length === 0 ? <Vacio>No hay pedidos en este estado.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{d.data.map(p => <Link key={p.id} href={`/ventas/pedido?id=${p.id}`} className="block min-h-[68px] px-4 py-3 active:bg-[#F1F5EE]"><span className="flex items-start justify-between gap-2"><b className="text-[15px]">{p.nombre_comercial}</b><Chip t={PEDIDO[p.estado]} /></span><span className="text-sm text-[#6B6D64]">{p.numero_pedido} · {dia(p.created_at)} · <span className="tabular-nums">{clp(p.total)}</span></span></Link>)}</Caja>)}
    {d.data && d.data.length === n && n < 50 && <button className={`${boton2} mt-3`} onClick={() => setN(50)}>Ver más</button>}</>
}

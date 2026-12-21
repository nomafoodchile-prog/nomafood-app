'use client'
import { useState } from 'react'
import Link from 'next/link'
import { rpc } from '@/lib/ventas/api'
import { useYo } from '../../_c/Sesion'
import { Aviso, boton, boton2, Cabecera, Caja, campo, Campo, Chip, Estado, Hoja, useDatos, Vacio } from '../../_c/ui'
import { enDias } from '../../_c/acciones'

export default function Alertas() {
  const { refrescar } = useYo(), d = useDatos<any[]>('ven_notificaciones', {}, 60), [s, setS] = useState<any>(null), [r, setR] = useState(''), [f, setF] = useState(enDias(1, 9)), [error, setError] = useState('')
  const hacer = async (a: string) => { setError(''); try { await rpc('ven_alerta_gestionar', { p_id: s.id, p_accion: a, p_resultado: r || null, p_hasta: a === 'posponer' ? new Date(f).toISOString() : null }); setS(null); setR(''); d.cargar(); refrescar() } catch (e) { setError((e as Error).message) } }
  return <><Cabecera titulo="Notificaciones" sub="Se cierran solas cuando haces la gestión." /><Estado d={d} />
    {d.data && (d.data.length === 0 ? <Vacio>Estás al día.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{d.data.map(a => <div key={a.id} className="px-4 py-3"><div className="flex items-start justify-between gap-2"><Link href={a.tipo.startsWith('pedido_') ? `/ventas/pedido?id=${a.ref_id}` : `/ventas/cliente?id=${a.cliente_id}`} className="min-w-0"><b className="block text-[15px]">{a.titulo}</b><span className="text-sm text-[#6B6D64]">{a.nombre_comercial} · {a.detalle}</span></Link><Chip t={a.prioridad === 1 ? ['Urgente', 'rojo'] : a.prioridad === 2 ? ['Importante', 'ambar'] : ['Aviso', 'gris']} /></div><button className="min-h-[44px] text-sm font-semibold text-[#1F4D27]" onClick={() => { setError(''); setS(a) }}>Gestionar</button></div>)}</Caja>)}
    {s && <Hoja titulo={s.titulo} cerrar={() => setS(null)}><Campo label="¿Qué hiciste?"><textarea rows={2} className={`${campo} py-3`} value={r} onChange={e => setR(e.target.value)} /></Campo><button className={boton} onClick={() => hacer('resuelta')}>Marcar resuelta</button><Campo label="Recordármelo el"><input type="datetime-local" className={campo} value={f} onChange={e => setF(e.target.value)} /></Campo><button className={boton2} onClick={() => hacer('posponer')}>Posponer</button><button className={boton2} onClick={() => hacer('cerrada')}>Cerrar sin gestión</button><Aviso>{error}</Aviso></Hoja>}</>
}

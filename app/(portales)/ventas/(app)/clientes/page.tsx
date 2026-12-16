'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Plus, Search, SlidersHorizontal } from 'lucide-react'
import { interpretar, type Filtros } from '@/lib/ventas/consulta'
import { ACTIVIDAD, ADMIN, clp, OPORTUNIDAD, PEDIDO } from '@/lib/ventas/textos'
import { useYo } from '../../_c/Sesion'
import { Cabecera, Caja, campo, Campo, Chip, Estado, Titulo, useDatos, Vacio, boton2 } from '../../_c/ui'
import { HojaAgendar, HojaContacto } from '../../_c/acciones'

export default function Clientes() {
  const { yo } = useYo(), sp = useSearchParams(), router = useRouter(), para = sp.get('para'), global = sp.get('global')
  const [texto, setTexto] = useState(''), [frase, setFrase] = useState(''), [verF, setVerF] = useState(false), [n, setN] = useState(20), [sel, setSel] = useState<{ id: string; nombre: string } | null>(null)
  const inicial = (): Filtros => ({ ...(sp.get('dias') && { dias_sin_comprar: Number(sp.get('dias')) }), ...(sp.get('actividad') && { actividad: sp.get('actividad')! }), ...(sp.get('oportunidad') && { oportunidad: sp.get('oportunidad')! }) })
  const [f, setF] = useState<Filtros>(inicial)
  useEffect(() => { setF(inicial()); setTexto('') }, [sp]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => { setFrase(texto); setN(20) }, 300); return () => clearTimeout(t) }, [texto])
  const i = interpretar(frase), filtros = { ...f, ...i.filtros, ...(para === 'pedido' ? { estado_admin: 'aprobado' } : {}), ...(global ? {} : { grupo: 'clientes' }) }
  const d = useDatos('ven_buscar', { p_q: i.q, p_filtros: filtros, p_limite: Math.min(n, 50) }), r = d.data
  const poner = (k: keyof Filtros, v: string) => setF(x => { const y = { ...x }; if (v) (y as any)[k] = k === 'dias_sin_comprar' ? Number(v) : v; else delete y[k]; return y })
  const activos = Object.keys(f).length
  function tocar(c: any) {
    const s = { id: c.id, nombre: c.nombre_comercial }
    if (para === 'visita') router.push(`/ventas/visita?cliente=${c.id}`); else if (para === 'pedido') router.push(`/ventas/catalogo?cliente=${c.id}`); else if (para) setSel(s); else router.push(`/ventas/cliente?id=${c.id}`)
  }
  return <>
    <Cabecera titulo={para === 'visita' ? '¿A quién visitas?' : para === 'agenda' ? '¿Con quién agendas?' : para === 'llamada' ? '¿A quién llamaste?' : para === 'pedido' ? '¿Para quién es el pedido?' : global ? 'Buscar' : 'Clientes'} volver={para ? '/ventas' : undefined} />
    <div className="flex gap-2"><label className="relative flex-1"><span className="sr-only">Buscar</span><Search size={18} className="absolute left-3.5 top-[15px] text-[#8C8D84]" /><input autoFocus={!!global || !!para} type="search" className={`${campo} pl-10`} placeholder="Nombre, RUT, teléfono, comuna…" value={texto} onChange={e => setTexto(e.target.value)} /></label>
      <button aria-expanded={verF} aria-label="Filtros" onClick={() => setVerF(!verF)} className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-xl border ${activos ? 'border-[#1F4D27] bg-[#E3EFE4] text-[#1F4D27]' : 'border-[#D5D2C5] bg-white'}`}><SlidersHorizontal size={19} /></button></div>
    <p className="mt-2 text-xs text-[#6B6D64]">Puedes escribir frases: “restaurantes de Viña del Mar con más de 10 días sin comprar”.</p>
    {verF && <Caja className="mt-3 space-y-3">
      <Campo label="Tipo de negocio"><select className={campo} value={f.categoria_id || ''} onChange={e => poner('categoria_id', e.target.value)}><option value="">Todos</option>{yo.categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
      <Campo label="Actividad"><select className={campo} value={f.actividad || ''} onChange={e => poner('actividad', e.target.value)}><option value="">Todas</option>{Object.entries(ACTIVIDAD).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></Campo>
      <Campo label="Oportunidad"><select className={campo} value={f.oportunidad || ''} onChange={e => poner('oportunidad', e.target.value)}><option value="">Todas</option>{Object.entries(OPORTUNIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
      <Campo label="Estado administrativo"><select className={campo} value={f.estado_admin || ''} onChange={e => poner('estado_admin', e.target.value)}><option value="">Todos</option>{Object.entries(ADMIN).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></Campo>
      <div className="grid grid-cols-2 gap-3"><Campo label="Comuna"><input className={campo} value={f.comuna || ''} onChange={e => poner('comuna', e.target.value)} /></Campo><Campo label="Más de … días sin comprar"><input className={campo} inputMode="numeric" value={f.dias_sin_comprar || ''} onChange={e => poner('dias_sin_comprar', e.target.value.replace(/\D/g, ''))} /></Campo></div>
      {activos > 0 && <button className={boton2} onClick={() => setF({})}>Quitar filtros</button>}
    </Caja>}
    <div className="mt-4"><Estado d={d} /></div>
    {r && <>
      <Titulo extra={!para && <Link href="/ventas/registro" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#1F4D27]"><Plus size={17} />Registrar</Link>}>{global ? 'Clientes' : ''} {r.total_clientes} {r.total_clientes === 1 ? 'resultado' : 'resultados'}</Titulo>
      {r.clientes.length === 0 ? <Vacio>{para === 'pedido' ? 'No hay clientes aprobados con esos datos.' : 'No hay clientes de tu cartera con esos datos.'}</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{r.clientes.map((c: any) => <button key={c.id} onClick={() => tocar(c)} className="block min-h-[68px] w-full px-4 py-3 text-left active:bg-[#F1F5EE]">
        <span className="flex items-start justify-between gap-2"><b className="text-[15px]">{c.nombre_comercial}{c.sucursal && <span className="font-normal text-[#6B6D64]"> · {c.sucursal}</span>}</b><Chip t={ACTIVIDAD[c.actividad]} /></span>
        <span className="text-sm text-[#6B6D64]">{c.comuna}{c.categoria && ` · ${c.categoria}`}{c.dias != null && ` · ${c.dias} días desde su última compra`}</span></button>)}</Caja>}
      {r.total_clientes > r.clientes.length && n < 50 && <button className={`${boton2} mt-3`} onClick={() => setN(50)}>Ver más</button>}
      {r.total_clientes > 50 && n >= 50 && <p className="mt-3 text-center text-sm text-[#6B6D64]">Mostrando 50. Escribe algo más para acotar.</p>}
      {global && frase && <><Titulo>Productos</Titulo>{r.productos.length === 0 ? <Vacio>Sin productos.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{r.productos.map((p: any) => <Link key={p.id} href={`/ventas/catalogo?q=${encodeURIComponent(p.nombre)}`} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-[15px]"><span><b>{p.nombre}</b> <span className="text-sm text-[#6B6D64]">{p.sku}</span></span><span className="tabular-nums">{clp(p.precio)}</span></Link>)}</Caja>}
        <Titulo>Pedidos</Titulo>{r.pedidos.length === 0 ? <Vacio>Sin pedidos.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{r.pedidos.map((p: any) => <Link key={p.id} href={`/ventas/pedido?id=${p.id}`} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3"><span><b className="block text-[15px]">{p.numero_pedido}</b><span className="text-sm text-[#6B6D64]">{p.nombre_comercial}</span></span><Chip t={PEDIDO[p.estado]} /></Link>)}</Caja>}</>}
    </>}
    {sel && para === 'agenda' && <HojaAgendar cliente={sel} cerrar={() => setSel(null)} listo={() => router.push('/ventas/agenda')} />}
    {sel && para === 'llamada' && <HojaContacto tipo="llamada" cliente={sel} cerrar={() => setSel(null)} listo={() => router.push(`/ventas/cliente?id=${sel.id}`)} />}
  </>
}

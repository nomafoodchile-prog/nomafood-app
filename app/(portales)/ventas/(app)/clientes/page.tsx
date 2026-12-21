'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChevronDown, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { interpretar, type Filtros } from '@/lib/ventas/consulta'
import { ACTIVIDAD, ADMIN, clp, OPORTUNIDAD, PEDIDO, RECOMPRA } from '@/lib/ventas/textos'
import { useYo } from '../../_c/Sesion'
import { Cabecera, Caja, campo, Campo, Chip, Estado, Titulo, useDatos, Vacio, boton2 } from '../../_c/ui'
import { HojaAgendar, HojaContacto } from '../../_c/acciones'

const GRUPOS: [string, string][] = [['', 'Todos'], ['comuna', 'Comuna'], ['actividad', 'Estado'], ['recompra', 'Recompra']]
const nombreGrupo = (por: string, g: any) => por === 'comuna' ? g.nombre : por === 'actividad' ? ACTIVIDAD[g.clave]?.[0] : RECOMPRA[g.clave]
const ordenar = (por: string, gs: any[]) => { const o = Object.keys(por === 'actividad' ? ACTIVIDAD : RECOMPRA); return por === 'comuna' ? gs : [...gs].sort((a, b) => o.indexOf(a.clave) - o.indexOf(b.clave)) }

function Fila({ c, tocar }: { c: any; tocar: (c: any) => void }) {
  return <button onClick={() => tocar(c)} className="block min-h-[68px] w-full px-4 py-3 text-left active:bg-[#F1F5EE]">
    <span className="flex items-start justify-between gap-2"><b className="text-[15px]">{c.nombre_comercial}{c.sucursal && <span className="font-normal text-[#6B6D64]"> · {c.sucursal}</span>}</b><Chip t={ACTIVIDAD[c.actividad]} /></span>
    <span className="block text-sm text-[#6B6D64]">{c.comuna}{c.categoria && ` · ${c.categoria}`}</span>
    {c.dias != null && <span className="block text-sm text-[#6B6D64]">{c.ritmo_dias ? `Ritmo: ${RECOMPRA[c.recompra].toLowerCase()}` : RECOMPRA[c.recompra]} · última compra hace {c.dias} {c.dias === 1 ? 'día' : 'días'}</span>}</button>
}
// Un grupo plegable: al abrirlo pide solo sus clientes, con los mismos filtros.
function Grupo({ por, g, q, filtros, tocar }: { por: string; g: any; q: string; filtros: Filtros; tocar: (c: any) => void }) {
  const [abierto, setAbierto] = useState(false), [n, setN] = useState(20)
  const d = useDatos(abierto ? 'ven_buscar' : null, { p_q: q, p_filtros: { ...filtros, agrupar: undefined, [por]: g.clave }, p_limite: n })
  return <Caja className="!p-0"><button aria-expanded={abierto} onClick={() => setAbierto(!abierto)} className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-left"><b className="text-[15px]">{nombreGrupo(por, g)}</b><span className="flex items-center gap-2 text-sm text-[#6B6D64]">{g.n} {g.n === 1 ? 'cliente' : 'clientes'}<ChevronDown size={18} className={abierto ? 'rotate-180' : ''} /></span></button>
    {abierto && <div className="divide-y divide-[#EFEDE4] border-t border-[#EFEDE4]"><Estado d={d} />{d.data?.clientes.map((c: any) => <Fila key={c.id} c={c} tocar={tocar} />)}
      {d.data && d.data.total_clientes > d.data.clientes.length && (n < 50 ? <button className="min-h-[48px] w-full text-sm font-semibold text-[#1F4D27]" onClick={() => setN(50)}>Ver más</button> : <p className="px-4 py-3 text-sm text-[#6B6D64]">Mostrando 50. Usa los filtros para acotar.</p>)}</div>}</Caja>
}

export default function Clientes() {
  const { yo } = useYo(), sp = useSearchParams(), router = useRouter(), para = sp.get('para'), global = sp.get('global')
  const [texto, setTexto] = useState(''), [frase, setFrase] = useState(''), [verF, setVerF] = useState(false), [n, setN] = useState(20), [sel, setSel] = useState<{ id: string; nombre: string } | null>(null)
  const inicial = (): Filtros => ({ ...(sp.get('dias') && { dias_sin_comprar: Number(sp.get('dias')) }), ...(sp.get('actividad') && { actividad: sp.get('actividad')! }), ...(sp.get('oportunidad') && { oportunidad: sp.get('oportunidad')! }) })
  const [f, setF] = useState<Filtros>(inicial)
  useEffect(() => { setF(inicial()); setTexto('') }, [sp]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => { setFrase(texto); setN(20) }, 300); return () => clearTimeout(t) }, [texto])
  const [por, setPor] = useState(''), [comunas, setComunas] = useState<string[]>([]), agrupable = !para && !global
  useEffect(() => { if (agrupable) setPor(sessionStorage.getItem('ventas:agrupar') || '') }, [agrupable])
  const agrupar = (v: string) => { setPor(v); sessionStorage.setItem('ventas:agrupar', v) }
  const i = interpretar(frase), filtros: Filtros = { ...f, ...i.filtros, ...(agrupable && por ? { agrupar: por } : {}), ...(para === 'pedido' ? { estado_admin: 'aprobado' } : {}), ...(global ? {} : { grupo: 'clientes' }) }
  const d = useDatos('ven_buscar', { p_q: i.q, p_filtros: filtros, p_limite: Math.min(n, 50) }), r = d.data
  useEffect(() => { if (r?.comunas) setComunas(r.comunas) }, [r])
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
      <Campo label="Estado de compra"><select className={campo} value={f.actividad || ''} onChange={e => poner('actividad', e.target.value)}><option value="">Todos</option><option value="atrasado">Sin comprar a tiempo</option><option value="por_perder">En riesgo de pérdida</option>{Object.entries(ACTIVIDAD).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></Campo>
      <Campo label="Cada cuánto compra"><select className={campo} value={f.recompra || ''} onChange={e => poner('recompra', e.target.value)}><option value="">Todos</option>{Object.entries(RECOMPRA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
      <Campo label="Oportunidad"><select className={campo} value={f.oportunidad || ''} onChange={e => poner('oportunidad', e.target.value)}><option value="">Todas</option>{Object.entries(OPORTUNIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
      <Campo label="Estado administrativo"><select className={campo} value={f.estado_admin || ''} onChange={e => poner('estado_admin', e.target.value)}><option value="">Todos</option>{Object.entries(ADMIN).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></Campo>
      <div className="grid grid-cols-2 gap-3"><Campo label="Comuna"><select className={campo} value={f.comuna || ''} onChange={e => poner('comuna', e.target.value)}><option value="">Todas</option>{comunas.map(c => <option key={c} value={c}>{c}</option>)}</select></Campo><Campo label="Más de … días sin comprar"><input className={campo} inputMode="numeric" value={f.dias_sin_comprar || ''} onChange={e => poner('dias_sin_comprar', e.target.value.replace(/\D/g, ''))} /></Campo></div>
      {activos > 0 && <button className={boton2} onClick={() => setF({})}>Quitar filtros</button>}
    </Caja>}
    {agrupable && <div role="group" aria-label="Agrupar por" className="mt-3"><span className="mb-1.5 block text-sm font-semibold text-[#3C463E]">Agrupar por</span><div className="grid grid-cols-4 gap-1 rounded-xl bg-[#ECEBE5] p-1">{GRUPOS.map(([k, t]) => <button key={k} aria-pressed={por === k} onClick={() => agrupar(k)} className={`min-h-[44px] rounded-lg text-[13px] font-semibold ${por === k ? 'bg-white text-[#1F4D27] shadow-sm' : 'text-[#55564F]'}`}>{t}</button>)}</div></div>}
    <div className="mt-4"><Estado d={d} /></div>
    {r && <>
      <Titulo extra={!para && <Link href="/ventas/registro" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#1F4D27]"><Plus size={17} />Registrar</Link>}>{global ? 'Clientes' : ''} {r.total_clientes} {r.total_clientes === 1 ? 'resultado' : 'resultados'}</Titulo>
      {r.clientes.length === 0 ? <Vacio>{para === 'pedido' ? 'No hay clientes aprobados con esos datos.' : 'No hay clientes de tu cartera con esos datos.'}</Vacio> : filtros.agrupar ? <div className="space-y-2">{ordenar(por, r.grupos || []).map((g: any) => <Grupo key={`${por}:${g.clave}`} por={por} g={g} q={i.q} filtros={filtros} tocar={tocar} />)}</div> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{r.clientes.map((c: any) => <Fila key={c.id} c={c} tocar={tocar} />)}</Caja>}
      {!filtros.agrupar && r.total_clientes > r.clientes.length && n < 50 && <button className={`${boton2} mt-3`} onClick={() => setN(50)}>Ver más</button>}
      {!filtros.agrupar && r.total_clientes > 50 && n >= 50 && <p className="mt-3 text-center text-sm text-[#6B6D64]">Mostrando 50. Escribe algo más para acotar.</p>}
      {global && frase && <><Titulo>Productos</Titulo>{r.productos.length === 0 ? <Vacio>Sin productos.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{r.productos.map((p: any) => <Link key={p.id} href={`/ventas/catalogo?q=${encodeURIComponent(p.nombre)}`} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-[15px]"><span><b>{p.nombre}</b> <span className="text-sm text-[#6B6D64]">{p.sku}</span></span><span className="tabular-nums">{clp(p.precio)}</span></Link>)}</Caja>}
        <Titulo>Pedidos</Titulo>{r.pedidos.length === 0 ? <Vacio>Sin pedidos.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{r.pedidos.map((p: any) => <Link key={p.id} href={`/ventas/pedido?id=${p.id}`} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3"><span><b className="block text-[15px]">{p.numero_pedido}</b><span className="text-sm text-[#6B6D64]">{p.nombre_comercial}</span></span><Chip t={PEDIDO[p.estado]} /></Link>)}</Caja>}</>}
    </>}
    {sel && para === 'agenda' && <HojaAgendar cliente={sel} cerrar={() => setSel(null)} listo={() => router.push('/ventas/agenda')} />}
    {sel && para === 'llamada' && <HojaContacto tipo="llamada" cliente={sel} cerrar={() => setSel(null)} listo={() => router.push(`/ventas/cliente?id=${sel.id}`)} />}
  </>
}

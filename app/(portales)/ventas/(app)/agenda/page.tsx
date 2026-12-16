'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { rpc, usuario } from '@/lib/ventas/api'
import { borradores } from '@/lib/ventas/almacen'
import { AGENDA, CONTACTOS, dia, hora, RESULTADO, TIPO, ymd } from '@/lib/ventas/textos'
import { useYo } from '../../_c/Sesion'
import { Aviso, boton, boton2, Cabecera, Caja, campo, Campo, Chip, Estado, Hoja, Titulo, useDatos, Vacio } from '../../_c/ui'
import { enDias, HojaContacto } from '../../_c/acciones'

const d0 = (s: string) => new Date(s + 'T12:00:00'), mas = (s: string, n: number) => { const d = d0(s); d.setDate(d.getDate() + n); return ymd(d) }, lunes = (s: string) => mas(s, -((d0(s).getDay() + 6) % 7))
const PUNTO: Record<string, string> = { vencida: 'bg-[#C0392B]', realizada: 'bg-[#307139]', en_curso: 'bg-[#E0A100]', cancelada: 'bg-[#A5A69C]' }
export default function Agenda() {
  const { yo, pendientes } = useYo(), sp = useSearchParams(), [vista, setVista] = useState<'dia' | 'semana' | 'mes'>('dia'), [f, setF] = useState(sp.get('dia') || ymd(new Date())), [sel, setSel] = useState<any>(null), [modo, setModo] = useState(''), [fecha, setFecha] = useState(enDias(1)), [motivo, setMotivo] = useState(''), [error, setError] = useState(''), [porSync, setPorSync] = useState<Set<string>>(new Set())
  const ini = vista === 'dia' ? f : vista === 'semana' ? lunes(f) : lunes(f.slice(0, 8) + '01'), fin = vista === 'dia' ? f : mas(ini, vista === 'semana' ? 6 : 41)
  const q = useDatos<any[]>('ven_agenda', { p_desde: ini, p_hasta: fin }), todos = (q.data || []).map(a => porSync.has(a.id) ? { ...a, estado: 'pendiente_sync' } : a)
  useEffect(() => { usuario().then(borradores).then(b => setPorSync(new Set(b.filter(x => x.listo && x.actividad_id).map(x => x.actividad_id!)))).catch(() => {}) }, [pendientes])
  useEffect(() => { const id = sp.get('id'); if (id && q.data) { const a = q.data.find(x => x.id === id); if (a) setSel(a) } }, [sp, q.data])
  const mover = (n: number) => { if (vista === 'mes') { const d = d0(f.slice(0, 8) + '01'); d.setMonth(d.getMonth() + n); setF(ymd(d)) } else setF(mas(f, n * (vista === 'dia' ? 1 : 7))) }
  const aplicar = async (accion: string) => { setError(''); try { await rpc('ven_actividad_mover', { p_id: sel.id, p_accion: accion, p_fecha: accion === 'reprogramar' ? new Date(fecha).toISOString() : null, p_motivo: motivo || null }); setSel(null); setModo(''); q.cargar() } catch (e) { setError((e as Error).message) } }
  const abierta = sel && ['programada', 'vencida', 'reprogramada', 'en_curso'].includes(sel.estado), mia = sel?.miembro_id === yo.id
  const Fila = (a: any) => <button key={a.id} onClick={() => { setError(''); setModo(''); setSel(a) }} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left active:bg-[#F1F5EE]"><span className="w-12 text-sm font-bold tabular-nums">{hora(a.programada_para)}</span><span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{a.nombre_comercial}</b><span className="text-sm text-[#6B6D64]">{TIPO[a.tipo]} · {a.comuna}{yo.rol !== 'vendedor' && ` · ${a.vendedor}`}</span></span><Chip t={AGENDA[a.estado]} /></button>
  const delDia = (x: string) => todos.filter(a => ymd(new Date(a.programada_para)) === x)
  return <><div className="flex items-start justify-between"><Cabecera titulo="Agenda" /><Link href="/ventas/clientes?para=agenda" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#1F4D27]"><Plus size={18} />Agendar</Link></div>
    <div role="tablist" className="mb-3 grid grid-cols-3 rounded-xl bg-[#ECEBE5] p-1">{(['dia', 'semana', 'mes'] as const).map(v => <button key={v} role="tab" aria-selected={vista === v} onClick={() => setVista(v)} className={`min-h-[42px] rounded-lg text-sm font-semibold ${vista === v ? 'bg-white text-[#1F4D27] shadow-sm' : 'text-[#6B6D64]'}`}>{{ dia: 'Día', semana: 'Semana', mes: 'Mes' }[v]}</button>)}</div>
    <div className="mb-3 flex items-center justify-between"><button aria-label="Anterior" className="grid h-11 w-11 place-items-center" onClick={() => mover(-1)}><ChevronLeft /></button><button className="min-h-[44px] font-bold first-letter:uppercase" onClick={() => setF(ymd(new Date()))}>{vista === 'mes' ? d0(f).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }) : vista === 'dia' ? dia(d0(f)) : `${dia(d0(ini))} al ${dia(d0(fin))}`}</button><button aria-label="Siguiente" className="grid h-11 w-11 place-items-center" onClick={() => mover(1)}><ChevronRight /></button></div>
    <Estado d={q} />
    {q.data && vista === 'mes' && <><div className="grid grid-cols-7 gap-1 text-center text-xs text-[#6B6D64]">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x, i) => <span key={i}>{x}</span>)}{Array.from({ length: 42 }, (_, i) => mas(ini, i)).map(x => <button key={x} aria-label={`${dia(d0(x))}, ${delDia(x).length} actividades`} onClick={() => setF(x)} className={`flex h-12 flex-col items-center justify-center rounded-xl text-sm ${x === f ? 'bg-[#1F4D27] font-bold text-white' : x.slice(0, 7) === f.slice(0, 7) ? 'bg-white text-[#1B241D]' : 'text-[#A5A69C]'}`}>{Number(x.slice(8))}<span className="mt-0.5 flex h-1.5 gap-0.5">{delDia(x).slice(0, 3).map(a => <i key={a.id} className={`h-1.5 w-1.5 rounded-full ${PUNTO[a.estado] || 'bg-[#4C86B5]'}`} />)}</span></button>)}</div><Titulo>{dia(d0(f))}</Titulo></>}
    {q.data && (vista === 'semana' ? Array.from({ length: 7 }, (_, i) => mas(ini, i)).map(x => <div key={x}><Titulo>{dia(d0(x))}</Titulo>{delDia(x).length ? <Caja className="divide-y divide-[#EFEDE4] !p-0">{delDia(x).map(Fila)}</Caja> : <p className="text-sm text-[#8C8D84]">Sin actividades</p>}</div>) : delDia(f).length ? <Caja className="divide-y divide-[#EFEDE4] !p-0">{delDia(f).map(Fila)}</Caja> : <Vacio>No hay actividades este día.</Vacio>)}
    {sel && modo !== 'contacto' && <Hoja titulo={sel.nombre_comercial} cerrar={() => setSel(null)}><div className="flex flex-wrap items-center gap-2 text-sm"><Chip t={AGENDA[sel.estado]} />{TIPO[sel.tipo]}, {dia(sel.programada_para)} {hora(sel.programada_para)}</div>
      {sel.automatica && <p className="text-sm text-[#6B6D64]">Seguimiento creado automáticamente.</p>}{sel.nota && <p className="text-sm">{sel.nota}</p>}{sel.resultado && <p className="text-sm">Resultado: {RESULTADO[sel.resultado]}</p>}{sel.motivo_cancelacion && <p className="text-sm">Motivo: {sel.motivo_cancelacion}</p>}
      {modo === '' && <>{abierta && mia && ([...CONTACTOS, 'seguimiento'].includes(sel.tipo) ? <button className={boton} onClick={() => setModo('contacto')}>Registrar resultado</button> : <Link className={boton} href={`/ventas/visita?cliente=${sel.cliente_id}&actividad=${sel.id}&tipo=${sel.tipo}&nombre=${encodeURIComponent(sel.nombre_comercial)}`}>{sel.estado === 'en_curso' ? 'Continuar visita' : 'Iniciar visita'}</Link>)}
        {sel.tipo === 'seguimiento' && abierta && mia && <Link className={boton2} href={`/ventas/visita?cliente=${sel.cliente_id}&actividad=${sel.id}&tipo=seguimiento`}>Hacerlo en visita</Link>}
        <Link className={boton2} href={`/ventas/cliente?id=${sel.cliente_id}`}>Ver cliente</Link>
        {abierta && sel.estado !== 'en_curso' && <div className="grid grid-cols-2 gap-2"><button className={boton2} onClick={() => setModo('reprogramar')}>Reprogramar</button><button className={boton2} onClick={() => setModo('cancelar')}>Cancelar visita</button></div>}</>}
      {modo === 'reprogramar' && <><Campo label="Nueva fecha y hora"><input type="datetime-local" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></Campo><Aviso>{error}</Aviso><button className={boton} onClick={() => aplicar('reprogramar')}>Reprogramar</button></>}
      {modo === 'cancelar' && <><Campo label="Motivo de la cancelación"><input className={campo} value={motivo} onChange={e => setMotivo(e.target.value)} /></Campo><Aviso>{error}</Aviso><button className={boton} onClick={() => aplicar('cancelar')}>Cancelar esta actividad</button></>}</Hoja>}
    {sel && modo === 'contacto' && <HojaContacto tipo={sel.tipo} actividadId={sel.id} cliente={{ id: sel.cliente_id, nombre: sel.nombre_comercial }} cerrar={() => setModo('')} listo={() => { setSel(null); setModo(''); q.cargar() }} />}
  </>
}

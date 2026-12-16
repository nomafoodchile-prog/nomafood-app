'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { CheckCircle2, CloudUpload, MapPin } from 'lucide-react'
import { guardarBorrador, borradores, type Borrador } from '@/lib/ventas/almacen'
import { leer, SinConexion, sincronizar, usuario } from '@/lib/ventas/api'
import { AGENDABLES, dia, hora, RESULTADO, TIPO } from '@/lib/ventas/textos'
import { useYo } from '../../_c/Sesion'
import { Aviso, boton, boton2, Cabecera, Caja, campo, Campo } from '../../_c/ui'
import { Camara } from '../../_c/Camara'

const GUION: Record<string, string> = { visita_1: 'Presenta la marca, identifica qué necesita, muestra el catálogo y define el próximo paso.', visita_2: 'Retoma su interés, entrega muestras, presenta la cotización y resuelve dudas.', visita_3: 'Negocia, acuerda condiciones y cierra, o evalúa si conviene continuar.' }
const ubicar = () => new Promise<{ lat?: number; lng?: number; precision_m?: number }>(ok => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision_m: Math.round(p.coords.accuracy) }), () => ok({}), { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }) : ok({}))

export default function Visita() {
  const { yo } = useYo(), sp = useSearchParams(), router = useRouter(), cid = sp.get('cliente') || '', aid = sp.get('actividad') || undefined
  const [b, setB] = useState<Borrador | null>(null), [cliente, setCliente] = useState<any>(null), [prods, setProds] = useState<string[]>([]), [error, setError] = useState(''), [ocupado, setOcupado] = useState(false), [fin, setFin] = useState<any>(null), [tipo, setTipo] = useState(sp.get('tipo') || '')
  const cargado = useRef(false)
  useEffect(() => { (async () => {
    const prev = (await borradores(await usuario())).find(x => x.cliente_id === cid && x.actividad_id === aid); if (prev) setB(prev); cargado.current = true
    leer('ven_cliente', { p_id: cid }).then(r => setCliente(r.data)).catch(e => { if (!(e instanceof SinConexion)) setError(e.message) })
    leer<any[]>('ven_catalogo', { p_cliente: cid }).then(r => setProds([...r.data].sort((x, y) => Number(y.recomendado) - Number(x.recomendado)).map(p => p.nombre))).catch(() => {})
  })() }, [cid, aid])
  // Cada cambio queda guardado en el teléfono: una llamada o un corte no borra nada.
  const poner = useCallback((x: Partial<Borrador>) => setB(v => { if (!v) return v; const n = { ...v, ...x }; guardarBorrador(n).catch(() => setError('El teléfono no tiene espacio para guardar la visita.')); return n }), [])

  async function iniciar() {
    setOcupado(true); setError('')
    const geo = yo.ubicacion ? await ubicar() : {}
    const n: Borrador = { clave: crypto.randomUUID(), usuario: await usuario(), cliente_id: cid, cliente: cliente?.nombre_comercial || sp.get('nombre') || 'Cliente', actividad_id: aid, tipo: tipo || undefined, iniciada_at: new Date().toISOString(), ...geo, ofrecidos: [], interes: [], muestras: [], objeciones: '', observaciones: '', resultado: '', prox_tipo: 'seguimiento', prox_fecha: '', listo: false }
    try { await guardarBorrador(n); try { await sincronizar(n) } catch (e) { if (!(e instanceof SinConexion)) throw e } setB(n) } catch (e) { setError((e as Error).message); const { borrarBorrador } = await import('@/lib/ventas/almacen'); await borrarBorrador(n.clave) }
    setOcupado(false)
  }
  async function finalizar() {
    if (!b) return
    const f = !b.foto ? 'Falta la fotografía del establecimiento.' : !b.resultado ? 'Selecciona el resultado de la visita.' : b.observaciones.trim().length < 3 ? 'Escribe una observación de la visita.' : b.resultado === 'muestras_entregadas' && !b.muestras.length ? 'Indica qué muestras entregaste.' : b.prox_fecha && new Date(b.prox_fecha) <= new Date() ? 'La próxima acción debe ser en el futuro.' : ''
    if (f) return setError(f)
    setOcupado(true); setError(''); const n = { ...b, listo: true, error: undefined }
    await guardarBorrador(n)
    try { setFin({ ok: true, ...(await sincronizar(n)) }) }
    catch (e) { if (e instanceof SinConexion) { setFin({ ok: false }); window.dispatchEvent(new Event('ventas:borrador')) } else { await guardarBorrador({ ...n, listo: false }); setB({ ...n, listo: false }); setError((e as Error).message) } }
    setOcupado(false)
  }
  if (fin) return <div className="space-y-4 pt-10 text-center">{fin.ok ? <CheckCircle2 size={56} className="mx-auto text-[#307139]" /> : <CloudUpload size={56} className="mx-auto text-[#B07A00]" />}
    <h1 className="text-2xl font-bold text-[#143026]">{fin.ok ? 'Visita realizada y validada' : 'Guardada en tu teléfono'}</h1>
    <p className="text-[#55564F]">{fin.ok ? fin.siguiente?.fecha ? `Próximo paso: ${TIPO[fin.siguiente.tipo]}, ${dia(fin.siguiente.fecha)} a las ${hora(fin.siguiente.fecha)}.` : 'Ya hay una próxima actividad en tu agenda.' : 'No hay señal. Queda pendiente de validación y se enviará sola al recuperar conexión, con el portal abierto. No cierres sesión.'}</p>
    <Link href={fin.ok ? `/ventas/cliente?id=${cid}` : '/ventas'} className={boton}>{fin.ok ? 'Ver cliente' : 'Ir al inicio'}</Link></div>

  const nombre = cliente?.nombre_comercial || b?.cliente || 'Visita'
  if (!b) return <><Cabecera titulo={nombre} sub={cliente && [cliente.direccion_ef, cliente.comuna].filter(Boolean).join(', ')} volver={`/ventas/cliente?id=${cid}`} />
    <div className="space-y-4">{!aid && <Campo label="Tipo de visita" ayuda="Si lo dejas automático, se elige según el historial."><select className={campo} value={tipo} onChange={e => setTipo(e.target.value)}><option value="">Automático</option>{AGENDABLES.filter(t => t !== 'llamada').map(t => <option key={t} value={t}>{TIPO[t]}</option>)}</select></Campo>}
      {yo.ubicacion && <p className="flex gap-2 text-sm text-[#6B6D64]"><MapPin size={18} className="shrink-0" />Se registrará tu ubicación solo en este momento, si das permiso. No hay seguimiento continuo.</p>}
      <Aviso>{error}</Aviso><button className={boton} disabled={ocupado || !cid} onClick={iniciar}>{ocupado ? 'Iniciando…' : 'Iniciar visita'}</button></div></>

  const Lista = ({ k, t }: { k: 'ofrecidos' | 'interes' | 'muestras'; t: string }) => <details className="group rounded-2xl border border-[#E4E1D6] bg-white"><summary className="flex min-h-[52px] cursor-pointer items-center justify-between px-4 text-[15px] font-semibold">{t}<span className="text-sm font-normal text-[#6B6D64]">{b[k].length || 'Ninguno'}</span></summary>
    <div className="max-h-64 overflow-y-auto border-t border-[#EFEDE4] px-4 py-1">{prods.length === 0 && <p className="py-3 text-sm text-[#6B6D64]">El catálogo no está disponible sin conexión. Anótalo en observaciones.</p>}{prods.map(p => <label key={p} className="flex min-h-[46px] items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#1F4D27]" checked={b[k].includes(p)} onChange={e => poner({ [k]: e.target.checked ? [...b[k], p] : b[k].filter(x => x !== p) })} />{p}</label>)}</div></details>
  return <><Cabecera titulo={nombre} sub={`Visita en curso desde las ${hora(b.iniciada_at)}`} />
    {b.error && <div className="mb-4"><Aviso>{b.error}</Aviso></div>}
    {GUION[b.tipo || ''] && <Caja className="mb-4 !bg-[#E3EFE4] text-sm text-[#1F4D27]">{GUION[b.tipo!]}</Caja>}
    <div className="space-y-3"><h2 className="font-bold text-[#1F4D27]">Fotografía del local</h2><p className="text-sm text-[#6B6D64]">Fachada o letrero. Evita que aparezcan personas.</p>
      <Camara foto={b.foto} onFoto={(foto, m) => poner({ foto, foto_metodo: m, foto_at: new Date().toISOString() })} />
      <h2 className="pt-3 font-bold text-[#1F4D27]">Productos</h2>{Lista({ k: 'ofrecidos', t: 'Ofrecidos' })}{Lista({ k: 'interes', t: 'De interés' })}{Lista({ k: 'muestras', t: 'Muestras entregadas' })}
      <h2 className="pt-3 font-bold text-[#1F4D27]">Resultado</h2>
      <Campo label="¿Cómo terminó la visita?"><select className={campo} value={b.resultado} onChange={e => poner({ resultado: e.target.value })}><option value="">Elige una opción</option>{Object.entries(RESULTADO).filter(([k]) => k !== 'realizado').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
      <Campo label="Objeciones (opcional)"><input className={campo} value={b.objeciones} onChange={e => poner({ objeciones: e.target.value })} /></Campo>
      <Campo label="Observaciones"><textarea rows={3} className={`${campo} py-3`} value={b.observaciones} onChange={e => poner({ observaciones: e.target.value })} /></Campo>
      <Campo label="Próxima acción" ayuda="Si no eliges fecha, se agenda sola según el resultado."><input type="datetime-local" className={campo} value={b.prox_fecha} onChange={e => poner({ prox_fecha: e.target.value })} /></Campo>
      {b.prox_fecha && <Campo label="Tipo de acción"><select className={campo} value={b.prox_tipo} onChange={e => poner({ prox_tipo: e.target.value })}>{AGENDABLES.map(t => <option key={t} value={t}>{TIPO[t]}</option>)}</select></Campo>}
      <Aviso>{error}</Aviso><button className={boton} disabled={ocupado} onClick={finalizar}>{ocupado ? 'Enviando…' : 'Finalizar visita'}</button><button className={boton2} onClick={() => router.push('/ventas')}>Seguir después</button></div></>
}

'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { CalendarPlus, FileText, MapPinned, MessageCircle, Navigation, NotebookPen, Pencil, Phone, ShoppingCart, Store } from 'lucide-react'
import { rpc } from '@/lib/ventas/api'
import { rutFormato } from '@/lib/ventas/rut'
import { normalizarTelefonoCL, waLink } from '@/lib/whatsapp'
import { ACTIVIDAD, ADMIN, AGENDA, clp, COTIZACION, dia, hora, OPORTUNIDAD, PEDIDO, PERDIDA, RECOMPRA, RESULTADO, TIPO } from '@/lib/ventas/textos'
import { useYo } from '../../_c/Sesion'
import { Aviso, boton, boton2, Cabecera, Caja, campo, Campo, Chip, Estado, Hoja, Titulo, useDatos, Vacio } from '../../_c/ui'
import { HojaAgendar, HojaContacto } from '../../_c/acciones'

export default function Ficha() {
  const { yo } = useYo(), router = useRouter(), id = useSearchParams().get('id'), d = useDatos('ven_cliente', { p_id: id }, 60), c = d.data
  const [hoja, setHoja] = useState(''), [error, setError] = useState(''), [ok, setOk] = useState(''), [acepta, setAcepta] = useState(false), [mot, setMot] = useState(''), [det, setDet] = useState(''), [foto, setFoto] = useState('')
  const hacer = async (f: () => Promise<any>, m: string) => { setError(''); try { await f(); setHoja(''); setOk(m); d.cargar() } catch (e) { setError((e as Error).message) } }
  if (!c) return <><Cabecera titulo="Cliente" volver="/ventas/clientes" /><Estado d={d} /></>
  const s = { id: c.id, nombre: c.nombre_comercial }, tel = normalizarTelefonoCL(c.telefono), dir = [c.direccion_ef, c.comuna, c.region, 'Chile'].filter(Boolean).join(', '), wa = c.whatsapp || c.telefono
  const msg = `Hola${c.contacto_nombre ? ` ${c.contacto_nombre.split(' ')[0]}` : ''}, soy ${yo.nombre} de ${yo.marca}.`
  const B = ({ I, t, on, href }: { I: any; t: string; on?: () => void; href?: string }) => { const k = 'flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-2xl border border-[#E4E1D6] bg-white px-1 text-center text-xs font-semibold leading-tight text-[#1F4D27] active:bg-[#F1F5EE]'; const x = <><I size={20} />{t}</>
    return href ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" onClick={on} className={k}>{x}</a> : <button onClick={on} className={k}>{x}</button> }
  const L = ({ t, v }: { t: string; v: React.ReactNode }) => v ? <div className="flex justify-between gap-4 py-2 text-sm"><dt className="text-[#6B6D64]">{t}</dt><dd className="text-right font-medium">{v}</dd></div> : null
  return <>
    <Cabecera titulo={c.nombre_comercial} volver="/ventas/clientes" sub={<>{[c.sucursal, c.categoria, c.comuna].filter(Boolean).join(' · ')}{c.matriz && <> · Sucursal de {c.matriz}</>}</>} />
    <Estado d={d} />
    <div className="mb-4 flex flex-wrap gap-1.5"><Chip t={ACTIVIDAD[c.actividad]} /><Chip t={ADMIN[c.estado_admin]} /><Chip t={[OPORTUNIDAD[c.oportunidad_ef], 'azul']} />{c.potencial !== 'pendiente' && <Chip t={[`Potencial ${c.potencial}`, 'gris']} />}</div>
    {ok && <div className="mb-3"><Aviso tono="verde">{ok}</Aviso></div>}{error && !hoja && <div className="mb-3"><Aviso>{error}</Aviso></div>}
    <Link href={`/ventas/visita?cliente=${c.id}`} className={boton}><MapPinned size={19} />Iniciar visita</Link>
    <div className="mt-3 grid grid-cols-4 gap-2">
      {tel && <B I={Phone} t="Llamar" href={`tel:+${tel}`} on={() => setTimeout(() => setHoja('llamada'), 800)} />}
      {wa && <B I={MessageCircle} t="WhatsApp" href={waLink(wa, msg)} on={() => setTimeout(() => setHoja('whatsapp'), 800)} />}
      <B I={Navigation} t="Cómo llegar" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dir)}`} />
      <B I={CalendarPlus} t="Agendar" on={() => setHoja('agendar')} /><B I={NotebookPen} t="Seguimiento" on={() => setHoja('seguimiento')} />
      <B I={FileText} t="Cotizar" on={() => router.push(`/ventas/catalogo?cliente=${c.id}`)} />
      {c.estado_admin === 'aprobado' && <B I={ShoppingCart} t="Crear pedido" on={() => router.push(`/ventas/catalogo?cliente=${c.id}`)} />}
      <B I={Pencil} t="Editar" on={() => router.push(`/ventas/registro?id=${c.id}`)} />
    </div>
    {c.proxima && <Caja className="mt-4"><p className="text-sm text-[#6B6D64]">Próxima acción</p><p className="font-semibold">{TIPO[c.proxima.tipo]}, {dia(c.proxima.programada_para)} a las {hora(c.proxima.programada_para)}</p></Caja>}
    {c.estado_admin === 'registro_incompleto' && <Caja className="mt-4 space-y-3"><p className="text-sm">{c.solicitud_estado === 'rechazado' ? 'La Central rechazó la solicitud anterior. Corrige los datos y vuelve a enviarla.' : 'Para que pueda comprar, completa sus datos y envíalo a aprobación de la Central.'}</p><button className={boton2} onClick={() => { setError(''); setHoja('aprobar') }}>Enviar a aprobación</button></Caja>}
    <Titulo>Compras</Titulo>
    <Caja><div className="grid grid-cols-3 gap-3 text-center"><div><b className="block text-xl tabular-nums">{c.dias ?? '—'}</b><span className="text-xs text-[#6B6D64]">días sin comprar</span></div><div><b className="block text-xl tabular-nums">{c.n_pedidos}</b><span className="text-xs text-[#6B6D64]">pedidos válidos</span></div><div><b className="block text-xl tabular-nums">{clp(c.compra_mes)}</b><span className="text-xs text-[#6B6D64]">neto este mes</span></div></div>
      {c.n_pedidos > 0 && <div className="mt-3 border-t border-[#EFEDE4] pt-3 text-sm"><span className="text-[#6B6D64]">Cada cuánto compra</span><b className="block text-[15px]">{RECOMPRA[c.recompra]}{c.ritmo_dias != null && <span className="font-normal text-[#6B6D64]"> · unos {c.ritmo_dias} {c.ritmo_dias === 1 ? 'día' : 'días'} entre compras</span>}</b>
        {c.proxima_compra && <span className="text-[#6B6D64]">{c.dias > c.ritmo_dias ? 'Se esperaba una compra el' : 'Próxima compra esperada:'} {dia(`${c.proxima_compra}T12:00:00`)}</span>}</div>}
      {c.habituales.length > 0 && <div className="mt-3 border-t border-[#EFEDE4] pt-3 text-sm"><span className="text-[#6B6D64]">Suele comprar</span><ul>{c.habituales.map((h: any) => <li key={h.nombre} className="mt-1.5"><b>{h.nombre}</b><span className="block text-[#6B6D64]">En {h.veces} de {c.n_pedidos} {c.n_pedidos === 1 ? 'pedido' : 'pedidos'} · unas {Math.max(1, Math.round(h.cantidad / h.veces))} por pedido</span></li>)}</ul></div>}
      {c.pedidos.map((p: any) => <Link key={p.id} href={`/ventas/pedido?id=${p.id}`} className="mt-2 flex min-h-[48px] items-center justify-between border-t border-[#EFEDE4] pt-2 text-sm"><span><b>{p.numero_pedido}</b><br /><span className="text-[#6B6D64]">{dia(p.created_at)} · {clp(p.total)}</span></span><Chip t={PEDIDO[p.estado]} /></Link>)}</Caja>
    {c.cotizaciones.length > 0 && <><Titulo>Cotizaciones</Titulo><Caja className="divide-y divide-[#EFEDE4] !p-0">{c.cotizaciones.map((q: any) => <div key={q.id} className="px-4 py-3 text-sm"><div className="flex items-center justify-between"><b>N° {q.numero} · {clp(q.total)}</b><Chip t={COTIZACION[q.estado]} /></div>
      {q.estado === 'enviada' && <div className="mt-2 grid grid-cols-3 gap-2 text-xs font-semibold"><a className="grid min-h-[44px] place-items-center rounded-xl border border-[#D5D2C5]" target="_blank" rel="noreferrer" href={waLink(wa, `${msg} Te comparto la cotización N° ${q.numero}:\n${q.items.map((i: any) => `• ${i.cantidad} × ${i.producto_nombre}: ${clp(i.precio_final)} c/u + IVA`).join('\n')}\nTotal con IVA: ${clp(q.total)} (no incluye despacho)`)}>Compartir</a>
        <button className="min-h-[44px] rounded-xl border border-[#D5D2C5]" onClick={() => hacer(() => rpc('ven_cotizacion_estado', { p_id: q.id, p_estado: 'aceptada' }), 'Cotización aceptada.')}>La aceptó</button><button className="min-h-[44px] rounded-xl border border-[#D5D2C5]" onClick={() => hacer(() => rpc('ven_cotizacion_estado', { p_id: q.id, p_estado: 'rechazada' }), 'Cotización rechazada.')}>La rechazó</button></div>}</div>)}</Caja></>}
    <Titulo>Historial</Titulo>
    {c.actividades.length === 0 ? <Vacio>Aún no hay visitas ni llamadas.</Vacio> : <Caja className="divide-y divide-[#EFEDE4] !p-0">{c.actividades.map((a: any) => <div key={a.id} className="px-4 py-3 text-sm"><div className="flex items-center justify-between gap-2"><b>{TIPO[a.tipo]}</b><Chip t={a.estado === 'realizada' && a.evidencia_id ? ['Realizada y validada', 'verde'] : AGENDA[a.estado]} /></div><p className="text-[#6B6D64]">{dia(a.finalizada_at || a.programada_para)} {hora(a.finalizada_at || a.programada_para)} · {a.vendedor}{a.resultado && ` · ${RESULTADO[a.resultado]}`}</p>
      {a.observaciones && <p className="mt-1">{a.observaciones}</p>}{a.objeciones && <p className="mt-1">Objeciones: {a.objeciones}</p>}{a.muestras?.length > 0 && <p className="mt-1">Muestras: {a.muestras.join(', ')}</p>}{a.motivo_cancelacion && <p className="mt-1">Motivo: {a.motivo_cancelacion}</p>}
      {a.evidencia_id && <button onClick={() => setFoto(a.evidencia_id)} className="mt-1 min-h-[44px] font-semibold text-[#1F4D27]">Ver fotografía</button>}</div>)}</Caja>}
    <Titulo>Datos</Titulo>
    <Caja><dl className="divide-y divide-[#EFEDE4]"><L t="Contacto" v={[c.contacto_nombre, c.contacto_cargo].filter(Boolean).join(', ')} /><L t="Teléfono" v={c.telefono} /><L t="Correo" v={c.email_ef} /><L t="Razón social" v={c.razon_ef} /><L t="RUT" v={rutFormato(c.rut_ef)} /><L t="Dirección" v={c.direccion_ef} /><L t="Horario" v={c.horario_atencion} /><L t="Mejor hora para visitar" v={c.horario_visita} /><L t="Le interesa" v={c.productos_interes} /><L t="Observaciones" v={c.observaciones} /><L t="Vendedor" v={c.vendedor || 'Sin asignar'} /><L t="Zona" v={c.zona} /></dl></Caja>
    <div className="mt-4 space-y-2"><Link href={`/ventas/registro?matriz=${c.id}`} className={boton2}><Store size={18} />Agregar sucursal</Link>
      {c.oportunidad_ef === 'descartada' ? <><p className="text-center text-sm text-[#6B6D64]">Descartada por {PERDIDA[c.motivo_perdida]?.toLowerCase()}: {c.motivo_detalle}</p><button className={boton2} onClick={() => hacer(() => rpc('ven_oportunidad', { p_id: c.id, p_estado: 'contactado' }), 'Oportunidad reactivada.')}>Reactivar oportunidad</button></> : c.n_pedidos === 0 && <button className="min-h-[48px] w-full text-sm font-semibold text-[#9B2C1C]" onClick={() => { setError(''); setHoja('descartar') }}>Descartar oportunidad</button>}</div>
    {hoja === 'agendar' && <HojaAgendar cliente={s} cerrar={() => setHoja('')} listo={() => { setHoja(''); setOk('Actividad agendada.'); d.cargar() }} />}
    {['llamada', 'whatsapp', 'seguimiento'].includes(hoja) && <HojaContacto tipo={hoja} cliente={s} cerrar={() => setHoja('')} listo={() => { setHoja(''); setOk('Registro guardado.'); d.cargar() }} />}
    {hoja === 'aprobar' && <Hoja titulo="Enviar a aprobación" cerrar={() => setHoja('')}><label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-6 w-6 accent-[#1F4D27]" checked={acepta} onChange={e => setAcepta(e.target.checked)} />El cliente autoriza usar sus datos para crear su cuenta y contactarlo comercialmente.</label><Aviso>{error}</Aviso><button className={boton} disabled={!acepta} onClick={() => hacer(() => rpc('ven_cliente_enviar_aprobacion', { p_id: c.id, p_consentimiento: acepta }), 'Enviado a la Central para aprobación.')}>Enviar</button></Hoja>}
    {hoja === 'descartar' && <Hoja titulo="Descartar oportunidad" cerrar={() => setHoja('')}><Campo label="Motivo"><select className={campo} value={mot} onChange={e => setMot(e.target.value)}><option value="">Elige un motivo</option>{Object.entries(PERDIDA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo><Campo label="Justificación"><textarea className={`${campo} py-3`} rows={3} value={det} onChange={e => setDet(e.target.value)} /></Campo><Aviso>{error}</Aviso><button className={boton} disabled={!mot} onClick={() => hacer(() => rpc('ven_oportunidad', { p_id: c.id, p_estado: 'descartada', p_motivo: mot, p_detalle: det }), 'Oportunidad descartada. Puedes reactivarla cuando quieras.')}>Descartar</button></Hoja>}
    {foto && <Hoja titulo="Fotografía de la visita" cerrar={() => setFoto('')}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/api/portal/ventas/evidencia?id=${foto}`} alt="Establecimiento" className="w-full rounded-2xl" /></Hoja>}
  </>
}

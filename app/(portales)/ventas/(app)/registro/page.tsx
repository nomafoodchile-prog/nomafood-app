'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChevronDown } from 'lucide-react'
import { rpc } from '@/lib/ventas/api'
import { norm } from '@/lib/ventas/consulta'
import { rutFormato, rutValido } from '@/lib/ventas/rut'
import { REGIONES } from '@/lib/ventas/textos'
import { useYo } from '../../_c/Sesion'
import { Aviso, boton, boton2, Cabecera, campo, Campo, Estado, useDatos } from '../../_c/ui'

type F = Record<string, string>
const CAMPOS = ['nombre_comercial', 'categoria_id', 'categoria2_id', 'contacto_nombre', 'contacto_cargo', 'telefono', 'whatsapp', 'region', 'comuna', 'direccion', 'razon_social', 'rut', 'email', 'sucursal', 'horario_atencion', 'horario_visita', 'productos_interes', 'observaciones', 'potencial', 'frecuencia_dias', 'etiquetas']
export default function Registro() {
  const { yo } = useYo(), sp = useSearchParams(), router = useRouter(), id = sp.get('id'), matriz = sp.get('matriz')
  const regiones = REGIONES.filter(r => yo.zonas.some(z => z.regiones.includes(norm(r))))
  const base = useDatos(id || matriz ? 'ven_cliente' : null, { p_id: id || matriz })
  const [f, setF] = useState<F>({ region: regiones[0] || '', potencial: 'pendiente' }), [mas, setMas] = useState(!!id), [error, setError] = useState(''), [dup, setDup] = useState<any>(null), [ocupado, setOcupado] = useState(false), [k] = useState(() => crypto.randomUUID()), [puesto, setPuesto] = useState(false)
  useEffect(() => {
    const c = base.data; if (!c || puesto) return; setPuesto(true)
    const x: F = {}; for (const q of id ? CAMPOS : ['nombre_comercial', 'razon_social', 'rut', 'categoria_id', 'region']) if (c[q] != null) x[q] = Array.isArray(c[q]) ? c[q].join(', ') : String(c[q])
    if (x.rut || c.rut_ef) x.rut = rutFormato(x.rut || c.rut_ef); setF(v => ({ ...v, ...x }))
  }, [base.data, id, puesto])
  const u = (n: string) => ({ className: campo, value: f[n] || '', onChange: (e: any) => { setDup(null); setF(v => ({ ...v, [n]: e.target.value })) } })
  async function guardar(confirmar = false) {
    setError('')
    if (f.rut && !rutValido(f.rut)) return setError('El RUT no es válido. Revisa el dígito verificador.')
    setOcupado(true)
    try {
      const p: Record<string, unknown> = { id, matriz_id: id ? null : matriz, idem_key: k, confirmar }
      for (const n of CAMPOS) p[n] = (f[n] || '').trim() || null
      p.etiquetas = (f.etiquetas || '').split(',').map(s => s.trim()).filter(Boolean); p.potencial = f.potencial || 'pendiente'
      const r = await rpc('ven_cliente_guardar', { p }); if (r.ok) return router.replace(`/ventas/cliente?id=${r.id}`)
      setDup(r.duplicado)
    } catch (e) { setError((e as Error).message) }
    setOcupado(false)
  }
  if (!yo.zonas.length) return <><Cabecera titulo="Registrar cliente" volver="/ventas/clientes" /><Aviso tono="ambar">Aún no tienes una zona comercial asignada. Pídela a tu supervisor para registrar clientes.</Aviso></>
  return <><Cabecera titulo={id ? 'Editar cliente' : matriz ? 'Nueva sucursal' : 'Registrar cliente'} sub={id ? undefined : 'Con estos datos basta para empezar. El resto lo completas después.'} volver={id || matriz ? `/ventas/cliente?id=${id || matriz}` : '/ventas/clientes'} />
    {(id || matriz) && <Estado d={base} />}
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); guardar() }}>
      <Campo label="Nombre del establecimiento"><input required {...u('nombre_comercial')} /></Campo>
      {matriz && <Campo label="Nombre de la sucursal"><input required {...u('sucursal')} /></Campo>}
      <Campo label="Tipo de negocio"><select required {...u('categoria_id')}><option value="">Elige uno</option>{yo.categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
      <Campo label="Encargado de compras"><input autoComplete="off" {...u('contacto_nombre')} /></Campo>
      <Campo label="Teléfono"><input type="tel" inputMode="tel" autoComplete="off" placeholder="9 1234 5678" {...u('telefono')} /></Campo>
      <Campo label="Región"><select required {...u('region')}>{regiones.map(r => <option key={r}>{r}</option>)}</select></Campo>
      <Campo label="Comuna"><input required autoComplete="off" {...u('comuna')} /></Campo>
      <Campo label="Dirección"><input autoComplete="off" {...u('direccion')} /></Campo>
      <button type="button" aria-expanded={mas} onClick={() => setMas(!mas)} className={boton2}>Más datos<ChevronDown size={18} className={mas ? 'rotate-180' : ''} /></button>
      {mas && <>
        <Campo label="RUT" ayuda="Necesario para la aprobación"><input {...u('rut')} onBlur={() => f.rut && setF(v => ({ ...v, rut: rutFormato(v.rut) }))} placeholder="76.123.456-7" /></Campo>
        <Campo label="Razón social"><input {...u('razon_social')} /></Campo><Campo label="Correo"><input type="email" {...u('email')} /></Campo>
        <Campo label="Cargo del contacto"><input {...u('contacto_cargo')} /></Campo><Campo label="WhatsApp, si es otro número"><input type="tel" {...u('whatsapp')} /></Campo>
        {!matriz && <Campo label="Sucursal"><input {...u('sucursal')} /></Campo>}
        <Campo label="Categoría secundaria"><select {...u('categoria2_id')}><option value="">Ninguna</option>{yo.categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
        <Campo label="Horario de atención"><input {...u('horario_atencion')} /></Campo><Campo label="Mejor hora para visitar"><input {...u('horario_visita')} /></Campo>
        <Campo label="Productos de interés"><input {...u('productos_interes')} /></Campo>
        <Campo label="Potencial"><select {...u('potencial')}><option value="pendiente">Pendiente de evaluación</option><option value="alto">Alto</option><option value="medio">Medio</option><option value="bajo">Bajo</option></select></Campo>
        <Campo label="¿Cada cuántos días debería comprar?" ayuda="Déjalo vacío: el portal lo calcula solo con sus compras"><input inputMode="numeric" {...u('frecuencia_dias')} /></Campo>
        <Campo label="Etiquetas, separadas por coma"><input {...u('etiquetas')} /></Campo><Campo label="Observaciones"><textarea rows={3} {...u('observaciones')} className={`${campo} py-3`} /></Campo></>}
      <Aviso>{error}</Aviso>
      {dup && <div className="space-y-3"><Aviso tono="ambar">{dup.visible ? <>Ya tienes a <b>{dup.nombre}</b> con el mismo {dup.motivo === 'telefono' ? 'teléfono' : dup.motivo}.</> : `Ya existe un registro con el mismo ${dup.motivo === 'telefono' ? 'teléfono' : dup.motivo}. Pide a tu supervisor que lo revise.`}</Aviso>
        {dup.visible && <><Link href={`/ventas/cliente?id=${dup.cliente_id}`} className={boton2}>Abrir ese cliente</Link>{dup.motivo !== 'nombre' && <Link href={`/ventas/registro?matriz=${dup.cliente_id}`} className={boton2}>Es otra sucursal</Link>}</>}
        {!dup.bloquea && <button type="button" className={boton2} onClick={() => guardar(true)}>Es otro local, guardar igual</button>}</div>}
      <button className={boton} disabled={ocupado}>{id ? 'Guardar cambios' : 'Guardar cliente'}</button>
    </form></>
}

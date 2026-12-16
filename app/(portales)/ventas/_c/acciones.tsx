'use client'
import { useState } from 'react'
import { rpc } from '@/lib/ventas/api'
import { AGENDABLES, RESULTADO, TIPO } from '@/lib/ventas/textos'
import { Aviso, boton, campo, Campo, Hoja } from './ui'

const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16)
export const enDias = (n: number, h = 10) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return local(d) }

export function HojaAgendar({ cliente, cerrar, listo }: { cliente: { id: string; nombre: string }; cerrar: () => void; listo: () => void }) {
  const [tipo, setTipo] = useState('visita_1'), [fecha, setFecha] = useState(enDias(1)), [dur, setDur] = useState(30), [nota, setNota] = useState(''), [error, setError] = useState(''), [aviso, setAviso] = useState(''), [ocupado, setOcupado] = useState(false), [k] = useState(() => crypto.randomUUID())
  async function guardar() {
    setOcupado(true); setError('')
    try { const r = await rpc('ven_actividad_programar', { p: { cliente_id: cliente.id, tipo, fecha: new Date(fecha).toISOString(), duracion_min: dur, nota: nota || null, idem_key: k } })
      if (r.conflictos) { setAviso(`Quedó agendada, pero se cruza con ${r.conflictos} actividad(es) de tu agenda.`); setOcupado(false) } else listo()
    } catch (e) { setError((e as Error).message); setOcupado(false) }
  }
  return <Hoja titulo={`Agendar con ${cliente.nombre}`} cerrar={aviso ? listo : cerrar}>
    {aviso ? <><Aviso tono="ambar">{aviso}</Aviso><button className={boton} onClick={listo}>Entendido</button></> : <>
      <Campo label="Tipo"><select className={campo} value={tipo} onChange={e => setTipo(e.target.value)}>{AGENDABLES.map(t => <option key={t} value={t}>{TIPO[t]}</option>)}</select></Campo>
      <Campo label="Fecha y hora"><input className={campo} type="datetime-local" value={fecha} onChange={e => setFecha(e.target.value)} /></Campo>
      <Campo label="Duración"><select className={campo} value={dur} onChange={e => setDur(Number(e.target.value))}>{[15, 30, 45, 60, 90].map(n => <option key={n} value={n}>{n} minutos</option>)}</select></Campo>
      <Campo label="Nota (opcional)"><input className={campo} value={nota} onChange={e => setNota(e.target.value)} /></Campo>
      <Aviso>{error}</Aviso><button className={boton} disabled={ocupado} onClick={guardar}>Agendar</button></>}
  </Hoja>
}

export function HojaContacto({ cliente, tipo: t0, actividadId, cerrar, listo }: { cliente: { id: string; nombre: string }; tipo: string; actividadId?: string; cerrar: () => void; listo: () => void }) {
  const [resultado, setR] = useState(''), [obs, setObs] = useState(''), [prox, setProx] = useState(''), [tp, setTp] = useState('llamada'), [error, setError] = useState(''), [ocupado, setOcupado] = useState(false), [k] = useState(() => crypto.randomUUID())
  async function guardar() {
    setOcupado(true); setError('')
    try { await rpc('ven_contacto_registrar', { p: { cliente_id: cliente.id, actividad_id: actividadId, tipo: t0, resultado, observaciones: obs || null, idem_key: k, proxima: prox ? { tipo: tp, fecha: new Date(prox).toISOString() } : null } }); listo() }
    catch (e) { setError((e as Error).message); setOcupado(false) }
  }
  return <Hoja titulo={`${TIPO[t0]}: ${cliente.nombre}`} cerrar={cerrar}>
    <Campo label="¿Cómo resultó?"><select className={campo} value={resultado} onChange={e => setR(e.target.value)}><option value="">Elige una opción</option>{['interesado', 'solicita_cotizacion', 'en_negociacion', 'acuerdo_compra', 'pide_volver', 'sin_contacto', 'no_interesado', 'realizado'].map(r => <option key={r} value={r}>{RESULTADO[r]}</option>)}</select></Campo>
    <Campo label="Observaciones y compromisos"><textarea className={`${campo} py-3`} rows={3} value={obs} onChange={e => setObs(e.target.value)} /></Campo>
    <Campo label="Próximo seguimiento (opcional)"><input className={campo} type="datetime-local" value={prox} onChange={e => setProx(e.target.value)} /></Campo>
    {prox && <Campo label="Tipo de seguimiento"><select className={campo} value={tp} onChange={e => setTp(e.target.value)}>{AGENDABLES.map(t => <option key={t} value={t}>{TIPO[t]}</option>)}</select></Campo>}
    <Aviso>{error}</Aviso><button className={boton} disabled={ocupado || !resultado} onClick={guardar}>Guardar registro</button>
  </Hoja>
}

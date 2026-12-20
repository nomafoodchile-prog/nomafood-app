'use client'

// Panel editable del BOT de WhatsApp de Brotes Asiáticos.
// Gerencia (y roles de la Central) puede editar aquí las respuestas del bot
// SIN tocar código ni pedir ayuda. Lo que se guarda viaja a app_config y el
// webhook lo usa en vivo en la siguiente respuesta.

import { useState, useEffect } from 'react'
import {
  Bot, Save, CheckCircle2, AlertCircle, RefreshCw, Sparkles,
  MessageCircle, Globe, Truck, Clock, ShoppingCart, CreditCard, Tag, Users,
  UserRound, Store, ChefHat, HelpCircle, Plus, Trash2,
} from 'lucide-react'

interface FaqItem { p: string; r: string }
interface UsoProducto { producto: string; info: string }
interface Mayorista { como: string; url_registro: string; avisar_persona: boolean }
interface InfoMarca {
  marca: string
  asistente_nombre: string
  que_es: string
  web: string
  despacho: { costo_clp: number; zona: string; excepciones: string[]; nota: string }
  horarios: string
  como_comprar: string
  mayorista: Mayorista
  productos_destacados: string[]
  medios_pago: string
  faq: FaqItem[]
  usos: UsoProducto[]
  saludo?: string
  cierre_humano?: string
}
interface Estado { ia_activa: boolean; wa_conectado: boolean; modelo: string }

const PLACEHOLDER_SALUDO =
  '(Si lo dejas vacío, el bot saluda automáticamente presentándose como asistente de la marca.)'

export default function WhatsAppBotPage() {
  const [info, setInfo] = useState<InfoMarca | null>(null)
  const [estado, setEstado] = useState<Estado | null>(null)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  // Productos como texto (una línea por producto) para editar cómodo.
  const [productosTexto, setProductosTexto] = useState('')

  useEffect(() => { cargar() }, [])

  async function cargar() {
    setCargando(true); setMsg(null)
    try {
      const r = await fetch('/api/central/whatsapp-bot')
      if (!r.ok) {
        setMsg({ tipo: 'error', texto: r.status === 403 ? 'No tienes permiso para ver esto.' : 'No se pudo cargar la configuración.' })
        setCargando(false); return
      }
      const d = await r.json()
      setInfo(d.info); setEstado(d.estado)
      setProductosTexto((d.info.productos_destacados || []).join('\n'))
    } catch {
      setMsg({ tipo: 'error', texto: 'Error de conexión.' })
    }
    setCargando(false)
  }

  function set<K extends keyof InfoMarca>(campo: K, valor: InfoMarca[K]) {
    setInfo(prev => prev ? { ...prev, [campo]: valor } : prev)
  }
  function setDespachoNota(nota: string) {
    setInfo(prev => prev ? { ...prev, despacho: { ...prev.despacho, nota } } : prev)
  }
  function setMayorista<K extends keyof Mayorista>(campo: K, valor: Mayorista[K]) {
    setInfo(prev => prev ? { ...prev, mayorista: { ...prev.mayorista, [campo]: valor } } : prev)
  }
  // FAQ (preguntas frecuentes)
  function setFaq(i: number, campo: keyof FaqItem, valor: string) {
    setInfo(prev => prev ? { ...prev, faq: prev.faq.map((f, idx) => idx === i ? { ...f, [campo]: valor } : f) } : prev)
  }
  function addFaq() { setInfo(prev => prev ? { ...prev, faq: [...prev.faq, { p: '', r: '' }] } : prev) }
  function delFaq(i: number) { setInfo(prev => prev ? { ...prev, faq: prev.faq.filter((_, idx) => idx !== i) } : prev) }
  // Usos / cocción
  function setUso(i: number, campo: keyof UsoProducto, valor: string) {
    setInfo(prev => prev ? { ...prev, usos: prev.usos.map((u, idx) => idx === i ? { ...u, [campo]: valor } : u) } : prev)
  }
  function addUso() { setInfo(prev => prev ? { ...prev, usos: [...prev.usos, { producto: '', info: '' }] } : prev) }
  function delUso(i: number) { setInfo(prev => prev ? { ...prev, usos: prev.usos.filter((_, idx) => idx !== i) } : prev) }

  async function guardar() {
    if (!info) return
    setGuardando(true); setMsg(null)
    const payload: InfoMarca = {
      ...info,
      productos_destacados: productosTexto.split('\n').map(s => s.trim()).filter(Boolean),
    }
    try {
      const r = await fetch('/api/central/whatsapp-bot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ info: payload }),
      })
      const d = await r.json()
      if (!r.ok) { setMsg({ tipo: 'error', texto: d.error || 'No se pudo guardar.' }); setGuardando(false); return }
      setInfo(d.info); setEstado(d.estado)
      setProductosTexto((d.info.productos_destacados || []).join('\n'))
      setMsg({ tipo: 'ok', texto: '¡Guardado! El bot ya responde con estos textos.' })
    } catch {
      setMsg({ tipo: 'error', texto: 'Error de conexión.' })
    }
    setGuardando(false)
  }

  return (
    <div className="min-h-screen bg-[#F8EDD9] p-4 md:p-6">
      {/* HEADER */}
      <div className="mb-5">
        <div className="flex items-center gap-2 mb-1">
          <Bot size={22} className="text-[#307139]" />
          <h1 className="text-xl font-bold text-[#1F4D27]">Bot de WhatsApp — Respuestas</h1>
        </div>
        <p className="text-sm text-gray-600">
          Edita aquí lo que responde el asistente de WhatsApp de Brotes. Guardas y queda activo al instante,
          sin tocar código.
        </p>
      </div>

      {/* ESTADO DE CONEXIÓN */}
      {estado && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
          <div className={`rounded-2xl border p-4 flex items-center gap-3 ${estado.wa_conectado ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200'}`}>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${estado.wa_conectado ? 'bg-green-100' : 'bg-gray-100'}`}>
              <MessageCircle size={18} className={estado.wa_conectado ? 'text-green-600' : 'text-gray-400'} />
            </div>
            <div>
              <p className="font-semibold text-sm text-[#1F4D27]">WhatsApp {estado.wa_conectado ? 'conectado ✅' : 'sin conectar'}</p>
              <p className="text-xs text-gray-500">{estado.wa_conectado ? 'El bot recibe y responde mensajes.' : 'Falta configurar las llaves en Vercel.'}</p>
            </div>
          </div>
          <div className={`rounded-2xl border p-4 flex items-center gap-3 ${estado.ia_activa ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`}>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${estado.ia_activa ? 'bg-green-100' : 'bg-amber-100'}`}>
              <Sparkles size={18} className={estado.ia_activa ? 'text-green-600' : 'text-amber-600'} />
            </div>
            <div>
              <p className="font-semibold text-sm text-[#1F4D27]">Cerebro IA {estado.ia_activa ? 'activo ✅' : 'dormido'}</p>
              <p className="text-xs text-gray-500">
                {estado.ia_activa
                  ? `Responde con IA (${estado.modelo}) usando estos datos.`
                  : 'Responde con reglas fijas usando estos datos. Agrega ANTHROPIC_API_KEY en Vercel para encender la IA.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* CÓMO PROBAR */}
      <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-5 flex gap-3">
        <div className="w-9 h-9 rounded-lg bg-[#307139]/10 flex items-center justify-center shrink-0">
          <MessageCircle size={16} className="text-[#307139]" />
        </div>
        <p className="text-xs text-gray-600 leading-relaxed">
          <span className="font-semibold text-gray-800">¿Cómo pruebo los cambios?</span> Escríbele
          <span className="font-semibold"> &quot;Hola&quot;</span> al número del bot desde tu teléfono y revisa la respuesta.
          Tras guardar, el bot usa estos textos de inmediato. Reclamos, pagos, cambios y cancelaciones
          <span className="font-semibold"> siempre</span> se derivan a una persona (eso no se edita, por seguridad).
        </p>
      </div>

      {cargando && (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-400 text-sm flex items-center justify-center gap-2">
          <RefreshCw size={16} className="animate-spin" /> Cargando…
        </div>
      )}

      {!cargando && info && (
        <div className="space-y-4">
          {/* NOMBRE DE LA ASISTENTE */}
          <Campo icon={<UserRound size={15} />} titulo="Nombre de la asistente" ayuda="Con este nombre se presenta el bot al cliente (ej: Catalina).">
            <input value={info.asistente_nombre} onChange={e => set('asistente_nombre', e.target.value)} placeholder="Catalina" className={inputCls} />
          </Campo>

          {/* SALUDO */}
          <Campo icon={<MessageCircle size={15} />} titulo="Saludo inicial" ayuda="Lo primero que ve el cliente al escribir. Déjalo vacío para el saludo automático (Catalina se presenta sola).">
            <textarea
              value={info.saludo || ''}
              onChange={e => set('saludo', e.target.value)}
              rows={2}
              placeholder={PLACEHOLDER_SALUDO}
              className={textareaCls}
            />
          </Campo>

          {/* QUÉ ES */}
          <Campo icon={<Tag size={15} />} titulo="¿Qué es Brotes Asiáticos?" ayuda="Descripción corta de la marca.">
            <textarea value={info.que_es} onChange={e => set('que_es', e.target.value)} rows={2} className={textareaCls} />
          </Campo>

          {/* WEB */}
          <Campo icon={<Globe size={15} />} titulo="Sitio web" ayuda="A dónde deriva el bot para ver catálogo, fotos y precios actualizados.">
            <input value={info.web} onChange={e => set('web', e.target.value)} className={inputCls} />
          </Campo>

          {/* DESPACHO */}
          <Campo icon={<Truck size={15} />} titulo="Despacho" ayuda="Lo que el bot responde sobre envíos (costo, zona, excepciones).">
            <textarea value={info.despacho.nota} onChange={e => setDespachoNota(e.target.value)} rows={2} className={textareaCls} />
          </Campo>

          {/* HORARIOS */}
          <Campo icon={<Clock size={15} />} titulo="Horarios de atención" ayuda="Horario de atención y coordinación de despachos.">
            <textarea value={info.horarios} onChange={e => set('horarios', e.target.value)} rows={2} className={textareaCls} />
          </Campo>

          {/* CÓMO COMPRAR (MINORISTA) */}
          <Campo icon={<ShoppingCart size={15} />} titulo="Cómo comprar — consumo propio (minorista)" ayuda="Pasos para comprar en la tienda web (cliente para consumo propio).">
            <textarea value={info.como_comprar} onChange={e => set('como_comprar', e.target.value)} rows={3} className={textareaCls} />
          </Campo>

          {/* CANAL MAYORISTA */}
          <Campo icon={<Store size={15} />} titulo="Canal mayorista (para negocios)" ayuda="Catalina NO manda al portal a un cliente nuevo (no puede entrar sin cuenta aprobada): lo guía a registrarse.">
            <label className="block text-xs font-medium text-gray-600 mb-1">Paso a paso que explica Catalina</label>
            <textarea value={info.mayorista.como} onChange={e => setMayorista('como', e.target.value)} rows={4} className={textareaCls} />
            <label className="block text-xs font-medium text-gray-600 mt-3 mb-1">Link del formulario «Solicitar cuenta mayorista»</label>
            <input value={info.mayorista.url_registro} onChange={e => setMayorista('url_registro', e.target.value)} placeholder="https://…  (si lo dejas vacío, Catalina pide los datos y deriva a una persona)" className={inputCls} />
            <label className="flex items-center gap-2 mt-3 text-sm text-gray-700 cursor-pointer select-none">
              <input type="checkbox" checked={info.mayorista.avisar_persona} onChange={e => setMayorista('avisar_persona', e.target.checked)} className="w-4 h-4 accent-[#307139]" />
              Además, avisar a una persona del equipo para dar seguimiento
            </label>
          </Campo>

          {/* MEDIOS DE PAGO */}
          <Campo icon={<CreditCard size={15} />} titulo="Medios de pago" ayuda="El bot NUNCA cobra; solo informa los medios disponibles.">
            <textarea value={info.medios_pago} onChange={e => set('medios_pago', e.target.value)} rows={2} className={textareaCls} />
          </Campo>

          {/* PRODUCTOS MÁS VENDIDOS */}
          <Campo icon={<Tag size={15} />} titulo="Productos más vendidos" ayuda="Uno por línea. Catalina los usa para recomendar y subir el ticket. Para precios/stock siempre deriva a la web.">
            <textarea
              value={productosTexto}
              onChange={e => setProductosTexto(e.target.value)}
              rows={4}
              placeholder={'Gyozas veganas\nArroz chaufa\n…'}
              className={textareaCls}
            />
          </Campo>

          {/* USOS Y COCCIÓN */}
          <Campo icon={<ChefHat size={15} />} titulo="Usos y cocción de productos" ayuda="Info VERDADERA de cada producto: qué es, cómo se cocina y tiempos. Catalina solo responde esto; si no está, deriva a una persona.">
            <div className="space-y-3">
              {info.usos.length === 0 && <p className="text-xs text-gray-400">Aún no hay productos. Agrega el primero 👇</p>}
              {info.usos.map((u, i) => (
                <div key={i} className="rounded-xl border border-gray-200 p-3 bg-gray-50/50 space-y-2">
                  <div className="flex items-center gap-2">
                    <input value={u.producto} onChange={e => setUso(i, 'producto', e.target.value)} placeholder="Producto (ej: Chicken Tutos)" className={inputCls + ' font-medium'} />
                    <button onClick={() => delUso(i)} className="text-gray-400 hover:text-red-600 shrink-0 p-1" title="Quitar"><Trash2 size={16} /></button>
                  </div>
                  <textarea value={u.info} onChange={e => setUso(i, 'info', e.target.value)} rows={2} placeholder="Cómo se cocina, tiempos, ideas para acompañar…" className={textareaCls} />
                </div>
              ))}
              <button onClick={addUso} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#307139] hover:text-[#255A2D]"><Plus size={15} /> Agregar producto</button>
            </div>
          </Campo>

          {/* PREGUNTAS FRECUENTES */}
          <Campo icon={<HelpCircle size={15} />} titulo="Preguntas frecuentes" ayuda="Pregunta → respuesta verdadera. Catalina responde con esto; si la pregunta no está, deriva a una persona.">
            <div className="space-y-3">
              {info.faq.length === 0 && <p className="text-xs text-gray-400">Aún no hay preguntas. Agrega la primera 👇</p>}
              {info.faq.map((f, i) => (
                <div key={i} className="rounded-xl border border-gray-200 p-3 bg-gray-50/50 space-y-2">
                  <div className="flex items-center gap-2">
                    <input value={f.p} onChange={e => setFaq(i, 'p', e.target.value)} placeholder="Pregunta (ej: ¿Los productos son congelados?)" className={inputCls + ' font-medium'} />
                    <button onClick={() => delFaq(i)} className="text-gray-400 hover:text-red-600 shrink-0 p-1" title="Quitar"><Trash2 size={16} /></button>
                  </div>
                  <textarea value={f.r} onChange={e => setFaq(i, 'r', e.target.value)} rows={2} placeholder="Respuesta…" className={textareaCls} />
                </div>
              ))}
              <button onClick={addFaq} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#307139] hover:text-[#255A2D]"><Plus size={15} /> Agregar pregunta</button>
            </div>
          </Campo>

          {/* CIERRE HUMANO */}
          <Campo icon={<Users size={15} />} titulo="Mensaje al derivar a una persona" ayuda="Lo que dice el bot cuando pasa el caso a alguien del equipo.">
            <textarea value={info.cierre_humano || ''} onChange={e => set('cierre_humano', e.target.value)} rows={2} placeholder="(Si lo dejas vacío, usa un mensaje amable por defecto.)" className={textareaCls} />
          </Campo>

          {/* MENSAJE DE ESTADO */}
          {msg && (
            <div className={`rounded-xl p-3 flex items-center gap-2 text-sm ${msg.tipo === 'ok' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
              {msg.tipo === 'ok' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {msg.texto}
            </div>
          )}

          {/* ACCIONES */}
          <div className="sticky bottom-3 flex items-center gap-3 bg-white/90 backdrop-blur rounded-2xl border border-gray-100 p-3 shadow-sm">
            <button
              onClick={guardar}
              disabled={guardando}
              className="inline-flex items-center gap-2 bg-[#307139] hover:bg-[#255A2D] disabled:opacity-50 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors"
            >
              {guardando ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
              {guardando ? 'Guardando…' : 'Guardar cambios'}
            </button>
            <button
              onClick={cargar}
              disabled={guardando}
              className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 px-3 py-2.5 rounded-xl transition-colors"
            >
              <RefreshCw size={15} /> Descartar y recargar
            </button>
          </div>
        </div>
      )}

      {!cargando && !info && msg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle size={16} /> {msg.texto}
        </div>
      )}
    </div>
  )
}

const inputCls = 'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#307139]/30 focus:border-[#307139]'
const textareaCls = inputCls + ' resize-y leading-relaxed'

function Campo({ icon, titulo, ayuda, children }: { icon: React.ReactNode; titulo: string; ayuda: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[#307139]">{icon}</span>
        <h3 className="text-sm font-semibold text-gray-800">{titulo}</h3>
      </div>
      <p className="text-xs text-gray-400 mb-2">{ayuda}</p>
      {children}
    </div>
  )
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, LogOut, ShoppingBag, Package, Tag, ArrowRight, Clock, Upload, CheckCircle2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { PALETA, PM_CSS, pmVars, detectarMarca, type MarcaKey } from '@/lib/portal/brand'

interface May { id: string; nombre: string; empresa: string | null; token: string; descuento_pct: number | null; marca?: string | null }
interface PedidoItem { producto_nombre?: string; cantidad?: number; unidad?: string }
interface Pedido { id: string; numero_pedido: string; estado: string; estado_entrega?: string; total: number; created_at: string; fecha_entrega_req: string | null; items?: PedidoItem[] }

function clp(n: number) { return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n || 0) }
function fecha(iso: string | null) { return iso ? new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' }) : '—' }

// Estado visible para el cliente + color (tokens de marca).
function estadoCliente(p: Pedido): { t: string; bg: string; fg: string } {
  const ee = p.estado_entrega || ''
  if (ee === 'entregado' || p.estado === 'entregado') return { t: 'Entregado', bg: 'rgba(47,113,57,.14)', fg: 'var(--pm-verde)' }
  if (['cargado', 'en_ruta', 'llego_cliente'].includes(ee)) return { t: 'En camino', bg: 'rgba(201,162,78,.18)', fg: '#8a6a16' }
  const m: Record<string, string> = { pendiente_pago: 'Pendiente de pago', confirmado: 'Confirmado', pagado: 'Pagado', en_preparacion: 'En preparación', listo_para_despacho: 'Listo para despacho', asignado: 'En despacho', borrador: 'Borrador', cancelado: 'Cancelado' }
  return { t: m[p.estado] || p.estado, bg: 'var(--pm-beige)', fg: 'var(--pm-pino)' }
}

export default function CuentaMayorista() {
  const router = useRouter()
  const [may, setMay] = useState<May | null>(null)
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [loading, setLoading] = useState(true)
  const [noCuenta, setNoCuenta] = useState(false)
  const [marca, setMarca] = useState<MarcaKey>('brotes')
  const [subiendo, setSubiendo] = useState<string | null>(null)
  const [enviados, setEnviados] = useState<Set<string>>(new Set())
  const [errComp, setErrComp] = useState<Record<string, string>>({})
  const [abierto, setAbierto] = useState<Set<string>>(new Set())
  function toggleDetalle(id: string) { setAbierto(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n }) }

  async function subirComprobante(pedidoId: string, file: File | undefined) {
    if (!file) return
    setSubiendo(pedidoId); setErrComp(m => ({ ...m, [pedidoId]: '' }))
    try {
      const { data: s } = await supabase.auth.getSession()
      const token = s.session?.access_token
      if (!token) { setErrComp(m => ({ ...m, [pedidoId]: 'Tu sesión expiró, vuelve a entrar.' })); return }
      const fd = new FormData(); fd.append('pedido_id', pedidoId); fd.append('file', file)
      const r = await fetch('/api/portal/mayoristas/comprobante', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setErrComp(m => ({ ...m, [pedidoId]: d.error || 'No se pudo subir.' })); return }
      setEnviados(prev => new Set(prev).add(pedidoId))
    } catch {
      setErrComp(m => ({ ...m, [pedidoId]: 'Revisa tu internet e intenta de nuevo.' }))
    } finally { setSubiendo(null) }
  }

  const cargar = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession()
    if (!s.session) { router.replace('/portal/mayoristas/login'); return }
    const { data: m } = await supabase.from('mayoristas').select('id, nombre, empresa, token, descuento_pct, marca').eq('profile_id', s.session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (!m) { setNoCuenta(true); setLoading(false); return }
    setMay(m as May)
    if ((m as May).marca === 'NOMMA FOOD') setMarca('nomma')
    // Pedidos vía el endpoint del portal (service-role): el SELECT directo a
    // mayorista_pedidos desde el cliente queda bloqueado por RLS y salía vacío.
    try {
      const r = await fetch(`/api/portal/mayoristas/${(m as May).token}`)
      const d = await r.json().catch(() => ({}))
      setPedidos((d?.pedidos as Pedido[]) || [])
    } catch { setPedidos([]) }
    setLoading(false)
  }, [router])

  useEffect(() => { setMarca(detectarMarca()) }, [])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    if (!may) return
    const ch = supabase.channel('mayorista-cuenta')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mayorista_pedidos', filter: `mayorista_id=eq.${may.id}` }, () => cargar())
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [may, cargar])

  async function salir() { await supabase.auth.signOut(); router.replace('/portal/mayoristas/login') }

  const pal = PALETA[marca]
  const vars = pmVars(marca)

  if (loading) return (
    <div className="pm" style={vars}>
      <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--pm-verde)' }} /></div>
    </div>
  )
  if (noCuenta) return (
    <div className="pm" style={vars}>
      <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}>
        <div>
          <p style={{ fontWeight: 700, color: 'var(--pm-pino)' }}>Tu cuenta aún no está vinculada a un cliente mayorista.</p>
          <button onClick={salir} className="pm-link" style={{ marginTop: 16 }}>Cerrar sesión</button>
        </div>
      </div>
    </div>
  )

  const activos = pedidos.filter(p => !['entregado', 'cancelado'].includes(p.estado) && p.estado_entrega !== 'entregado')

  return (
    <div className="pm" style={vars}>
      <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />

      <header className="pm-top">
        <div className="pm-top-in">
          <div className="pm-brand">
            {pal.logo ? <img src={pal.logo} alt={pal.name} /> : <span className="nm">{pal.name}</span>}
            <span className="tg">Portal Mayorista</span>
          </div>
          <div className="pm-sp" />
          <button onClick={salir} className="pm-ico" title="Salir" aria-label="Salir"><LogOut size={16} /></button>
        </div>
      </header>

      <main style={{ maxWidth: 520, margin: '0 auto', padding: '20px max(16px,env(safe-area-inset-left)) 40px', display: 'grid', gap: 16 }}>
        <div>
          <p style={{ fontSize: 13, color: 'var(--pm-gris)', margin: 0 }}>Hola,</p>
          <h1 className="disp" style={{ fontSize: 26, color: 'var(--pm-pino)', margin: '2px 0 0' }}>{may?.empresa || may?.nombre}</h1>
          {may?.descuento_pct ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 6, fontSize: 12, fontWeight: 700, padding: '4px 11px', borderRadius: 999, background: 'rgba(201,162,78,.16)', color: '#8a6a16' }}><Tag size={12} /> {may.descuento_pct}% de descuento mayorista</span> : null}
        </div>

        <a href={`/portal/mayoristas/${may?.token}`} style={{ display: 'block', background: 'linear-gradient(135deg,var(--pm-pino2),var(--pm-pino))', color: '#fff', borderRadius: 18, padding: 20, textDecoration: 'none', border: '1px solid var(--pm-oro)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <p style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}><ShoppingBag size={18} style={{ color: 'var(--pm-oro2)' }} /> Ver catálogo y pedir</p>
              <p style={{ color: 'rgba(255,255,255,.65)', fontSize: 13, margin: '4px 0 0' }}>Productos, precios y pago en línea</p>
            </div>
            <ArrowRight style={{ color: 'var(--pm-oro2)' }} />
          </div>
        </a>

        {activos.length > 0 && (
          <div>
            <h2 className="pm-h2" style={{ fontSize: 16, marginBottom: 10 }}>Pedidos en curso</h2>
            <div style={{ display: 'grid', gap: 10 }}>
              {activos.map(p => {
                const e = estadoCliente(p)
                const pendiente = p.estado === 'pendiente_pago'
                return (
                  <div key={p.id} className="pm-panel" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <p style={{ fontWeight: 700, color: 'var(--pm-pino)', fontSize: 14, margin: 0 }}>{p.numero_pedido}</p>
                        <p style={{ fontSize: 12, color: 'var(--pm-gris)', display: 'flex', alignItems: 'center', gap: 4, margin: 0 }}><Clock size={11} /> {p.fecha_entrega_req ? `Entrega ${fecha(p.fecha_entrega_req)} · ` : ''}{clp(p.total)}</p>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: e.bg, color: e.fg, whiteSpace: 'nowrap' }}>{e.t}</span>
                    </div>
                    {pendiente && (
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--pm-linea)' }}>
                        {enviados.has(p.id) ? (
                          <p style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--pm-verde)', display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}><CheckCircle2 size={14} /> Comprobante enviado. Estamos verificando tu pago. 🙌</p>
                        ) : (
                          <>
                            <p style={{ fontSize: 12, color: 'var(--pm-gris)', margin: '0 0 8px' }}>¿Ya pagaste por transferencia? Sube tu comprobante y lo confirmamos.</p>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, padding: '9px 14px', borderRadius: 11, cursor: subiendo === p.id ? 'default' : 'pointer', background: subiendo === p.id ? 'var(--pm-beige)' : 'var(--pm-pino)', color: subiendo === p.id ? 'var(--pm-gris)' : 'var(--pm-beige)' }}>
                              {subiendo === p.id ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} style={{ color: 'var(--pm-oro2)' }} />}
                              {subiendo === p.id ? 'Subiendo…' : 'Subir comprobante'}
                              <input type="file" accept="image/*,application/pdf" hidden disabled={subiendo === p.id} onChange={ev => subirComprobante(p.id, ev.target.files?.[0])} />
                            </label>
                            {errComp[p.id] && <p style={{ fontSize: 12, color: '#b4422f', marginTop: 8 }}>{errComp[p.id]}</p>}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div>
          <h2 className="pm-h2" style={{ fontSize: 16, marginBottom: 10 }}>Historial de pedidos</h2>
          {pedidos.length === 0 ? (
            <div className="pm-panel" style={{ textAlign: 'center', color: 'var(--pm-gris)', fontSize: 14 }}>
              <Package className="w-8 h-8" style={{ margin: '0 auto 8px', opacity: .3 }} />
              Aún no tienes pedidos. ¡Haz el primero desde el catálogo!
            </div>
          ) : (
            <div className="pm-panel" style={{ padding: 0, overflow: 'hidden' }}>
              {pedidos.map((p, i) => {
                const e = estadoCliente(p)
                const items = p.items || []
                const open = abierto.has(p.id)
                return (
                  <div key={p.id} style={{ borderTop: i === 0 ? 'none' : '1px solid var(--pm-beige)' }}>
                    <button type="button" onClick={() => { if (items.length) toggleDetalle(p.id) }} style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', cursor: items.length ? 'pointer' : 'default', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 16px' }}>
                      <div>
                        <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--pm-pino)', margin: 0 }}>{p.numero_pedido}</p>
                        <p style={{ fontSize: 12, color: 'var(--pm-gris)', margin: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
                          {fecha(p.created_at)}
                          {items.length > 0 && <span style={{ color: 'var(--pm-verde)', fontWeight: 700 }}>· {items.length} {items.length === 1 ? 'producto' : 'productos'} {open ? '▲' : '▼'}</span>}
                        </p>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--pm-tinta)', margin: 0 }}>{clp(p.total)}</p>
                        <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: e.bg, color: e.fg }}>{e.t}</span>
                      </div>
                    </button>
                    {open && items.length > 0 && (
                      <div style={{ padding: '0 16px 14px', display: 'grid', gap: 4 }}>
                        {items.map((it, k) => (
                          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, color: 'var(--pm-tinta)' }}>
                            <span>{it.producto_nombre || 'Producto'}</span>
                            <span style={{ color: 'var(--pm-gris)', whiteSpace: 'nowrap' }}>{it.cantidad ?? ''}{it.unidad ? ' ' + it.unidad : ''}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

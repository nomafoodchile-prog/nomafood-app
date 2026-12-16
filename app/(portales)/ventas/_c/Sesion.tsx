'use client'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { Bell, BookOpen, CalendarDays, Home, Loader2, LogOut, Package, Search, Users, CloudUpload } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { leer, sincronizarPendientes, usuario } from '@/lib/ventas/api'
import { borradores, limpiarTodo } from '@/lib/ventas/almacen'
import { Aviso, boton2 } from './ui'

export interface Yo { id: string; nombre: string; rol: string; empresa: string; marca: string; ubicacion: boolean; descuento_max_pct: number; zonas: { id: string; nombre: string; regiones: string[]; comunas: string[] }[]; categorias: { id: string; nombre: string }[] }
const Ctx = createContext<{ yo: Yo; alertas: number; pendientes: number; refrescar: () => void } | null>(null)
export const useYo = () => useContext(Ctx)!

const MENU = [['/ventas', 'Inicio', Home], ['/ventas/clientes', 'Clientes', Users], ['/ventas/agenda', 'Agenda', CalendarDays], ['/ventas/catalogo', 'Catálogo', BookOpen], ['/ventas/pedidos', 'Pedidos', Package]] as const
const SECCION: Record<string, string> = { '/ventas/cliente': '/ventas/clientes', '/ventas/registro': '/ventas/clientes', '/ventas/visita': '/ventas/agenda', '/ventas/pedido': '/ventas/pedidos' }

export async function salir() {
  const n = (await borradores(await usuario())).length
  if (n && !confirm(`Tienes ${n} visita(s) sin sincronizar en este teléfono. Si sales, se pierden. ¿Salir igual?`)) return
  await limpiarTodo(); await supabase.auth.signOut(); location.href = '/ventas/login'
}

export function Sesion({ children }: { children: ReactNode }) {
  const router = useRouter(), ruta = usePathname()
  const [yo, setYo] = useState<Yo | null>(null), [error, setError] = useState(''), [alertas, setAlertas] = useState(0), [pendientes, setPendientes] = useState(0)

  const refrescar = useCallback(async () => {
    await sincronizarPendientes().catch(() => {})
    setPendientes((await borradores(await usuario()).catch(() => [])).filter(b => b.listo).length)
    leer<unknown[]>('ven_notificaciones').then(r => setAlertas(r.data.length)).catch(() => {})
  }, [])
  useEffect(() => {
    navigator.serviceWorker?.register('/ventas-sw.js', { scope: '/ventas' }).catch(() => {})
    const { data: s } = supabase.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT' && navigator.onLine) router.replace('/ventas/login') })
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session && navigator.onLine) return router.replace('/ventas/login')
      leer<Yo>('ven_yo').then(r => setYo(r.data)).catch(e => setError(e.message))
    })
    return () => s.subscription.unsubscribe()
  }, [router])
  useEffect(() => {
    if (!yo) return
    refrescar(); const t = setInterval(refrescar, 60000)
    addEventListener('online', refrescar); addEventListener('ventas:borrador', refrescar)
    return () => { clearInterval(t); removeEventListener('online', refrescar); removeEventListener('ventas:borrador', refrescar) }
  }, [yo, refrescar])

  if (error) return <div className="mx-auto max-w-md space-y-4 p-6 pt-20"><Aviso>{error}</Aviso><button className={boton2} onClick={salir}>Cerrar sesión</button></div>
  if (!yo) return <div className="grid min-h-dvh place-items-center bg-[#FAF9F5]"><Loader2 className="animate-spin text-[#1F4D27]" aria-label="Cargando" /></div>
  const activa = SECCION[ruta] || ruta
  return <Ctx.Provider value={{ yo, alertas, pendientes, refrescar }}>
    <div className="min-h-dvh bg-[#FAF9F5] text-[#1B241D]">
      <header className="sticky top-0 z-30 bg-[#1F4D27] text-white"><div className="mx-auto flex max-w-md items-center gap-2 px-4 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
        <Link aria-label="Buscar cliente, producto o pedido" href="/ventas/clientes?global=1" className="flex min-h-[44px] flex-1 items-center gap-2 whitespace-nowrap rounded-xl bg-white/15 px-3 text-[13px] text-white/90"><Search size={18} />Cliente, producto o pedido</Link>
        <Link href="/ventas/alertas" aria-label={`Notificaciones: ${alertas}`} className="relative grid h-11 w-11 place-items-center"><Bell size={21} />{alertas > 0 && <b className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#F2C14E] px-1 text-[11px] text-[#143026]">{alertas > 99 ? '99+' : alertas}</b>}</Link>
        <button onClick={salir} aria-label="Cerrar sesión" className="grid h-11 w-9 place-items-center text-white/80"><LogOut size={19} /></button>
      </div></header>
      {pendientes > 0 && <button onClick={refrescar} className="flex min-h-[44px] w-full items-center justify-center gap-2 bg-[#FBEFD0] px-4 text-sm font-semibold text-[#7A4F00]"><CloudUpload size={17} />{pendientes} visita(s) por sincronizar. Toca para reintentar</button>}
      <main className="mx-auto max-w-md px-4 pb-28 pt-5">{children}</main>
      <nav aria-label="Menú principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E4E1D6] bg-white pb-[env(safe-area-inset-bottom)]"><div className="mx-auto flex max-w-md">
        {MENU.map(([h, t, I]) => <Link key={h} href={h} aria-current={activa === h ? 'page' : undefined} className={`flex min-h-[58px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${activa === h ? 'text-[#1F4D27]' : 'text-[#75776D]'}`}><I size={21} strokeWidth={activa === h ? 2.5 : 1.8} />{t}</Link>)}
      </div></nav></div></Ctx.Provider>
}

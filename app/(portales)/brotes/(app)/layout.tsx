'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { LayoutDashboard, Users, MessagesSquare, Megaphone, Images, Wallet, Scale, LogOut, Loader2, Sprout } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'

// 7 secciones del portal (IA del MVP 2). Las marcadas `pronto` están diseñadas
// pero aún NO habilitadas: muestran un panel "pendiente de habilitación".
const NAV = [
  { href: '/brotes', label: 'Resumen', icon: LayoutDashboard },
  { href: '/brotes/clientes', label: 'Clientes', icon: Users },
  { href: '/brotes/conversaciones', label: 'Conversaciones', icon: MessagesSquare, pronto: true },
  { href: '/brotes/campanas', label: 'Campañas', icon: Megaphone, pronto: true },
  { href: '/brotes/contenido', label: 'Contenido', icon: Images, pronto: true },
  { href: '/brotes/inversion', label: 'Inversión', icon: Wallet },
  { href: '/brotes/liquidacion', label: 'Liquidaciones', icon: Scale },
]

// Guard de cliente: solo chequea que haya sesión (igual que el portal chofer).
// El candado real por rol SocioBrotes vive en el SERVIDOR (endpoints
// /api/portal/brotes/*): un usuario sin ese rol ve el cascarón pero los datos
// vuelven 403. La Central, además, expulsa este rol en su propio layout.
export default function BrotesAppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      if (!data.session) router.replace('/brotes/login')
      else setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) router.replace('/brotes/login')
    })
    return () => { active = false; sub.subscription.unsubscribe() }
  }, [router])

  async function salir() {
    await supabase.auth.signOut()
    router.replace('/brotes/login')
  }

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#F8EDD9] flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-[#307139] animate-spin" />
      </div>
    )
  }

  const isActive = (href: string) =>
    href === '/brotes' ? pathname === '/brotes' : pathname.startsWith(href)

  return (
    <div className="min-h-screen bg-[#F8EDD9] flex flex-col">
      <header className="bg-[#1F4D27] text-white">
        <div className="max-w-2xl mx-auto w-full px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#307139] flex items-center justify-center">
              <Sprout className="w-5 h-5 text-[#F8EDD9]" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight">Brotes CRM</p>
              <p className="text-[11px] text-white/70 leading-tight">Portal del Socio</p>
            </div>
          </div>
          <button onClick={salir} className="flex items-center gap-1.5 text-xs text-white/80 hover:text-white">
            <LogOut size={15} /> Salir
          </button>
        </div>
      </header>

      <main className="flex-1 pb-28 max-w-2xl w-full mx-auto">{children}</main>

      <nav className="fixed bottom-0 inset-x-0 bg-[#1F4D27] text-white border-t border-white/10">
        <div className="max-w-2xl mx-auto grid grid-cols-4 gap-y-1 py-2 px-1">
          {NAV.map(item => {
            const active = isActive(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex flex-col items-center gap-0.5 py-1 text-[10px] ${active ? 'text-[#F8EDD9] font-semibold' : 'text-white/60'}`}
              >
                <item.icon size={19} />
                <span className="leading-tight">{item.label}</span>
                {item.pronto && (
                  <span className="absolute top-0 right-2 w-1.5 h-1.5 rounded-full bg-[#e0b24a]" title="Pendiente de habilitación" />
                )}
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

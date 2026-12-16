'use client'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronLeft, Loader2, X, WifiOff } from 'lucide-react'
import { leer } from '@/lib/ventas/api'

const TONO: Record<string, string> = { verde: 'bg-[#E3EFE4] text-[#1F4D27]', ambar: 'bg-[#FBEFD0] text-[#7A4F00]', rojo: 'bg-[#FBE3DF] text-[#9B2C1C]', azul: 'bg-[#E2ECF5] text-[#1F4A70]', gris: 'bg-[#ECEBE5] text-[#55564F]' }
export const Chip = ({ t }: { t?: [string, string] }) => t ? <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONO[t[1]]}`}>{t[0]}</span> : null
export const Caja = ({ children, className = '' }: { children: ReactNode; className?: string }) => <section className={`rounded-2xl border border-[#E4E1D6] bg-white p-4 ${className}`}>{children}</section>
export const Titulo = ({ children, extra }: { children: ReactNode; extra?: ReactNode }) => <div className="mb-2 mt-6 flex items-center justify-between"><h2 className="text-base font-bold text-[#1F4D27]">{children}</h2>{extra}</div>
export const boton = 'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1F4D27] px-4 text-[15px] font-semibold text-white active:bg-[#143026] disabled:opacity-50'
export const boton2 = 'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#1F4D27]/30 bg-white px-4 text-[15px] font-semibold text-[#1F4D27] active:bg-[#F1F5EE] disabled:opacity-50'
export const campo = 'min-h-[48px] w-full rounded-xl border border-[#D5D2C5] bg-white px-3.5 text-base text-[#1B241D] placeholder:text-[#8C8D84] focus:border-[#1F4D27] focus:outline-none focus:ring-2 focus:ring-[#1F4D27]/20'

export function Campo({ label, children, ayuda }: { label: string; children: ReactNode; ayuda?: string }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-semibold text-[#3C463E]">{label}</span>{children}{ayuda && <span className="mt-1 block text-xs text-[#6B6D64]">{ayuda}</span>}</label>
}
export const Aviso = ({ children, tono = 'rojo' }: { children: ReactNode; tono?: string }) => children ? <p role="alert" className={`rounded-xl px-3.5 py-3 text-sm ${TONO[tono]}`}>{children}</p> : null
export const Vacio = ({ children }: { children: ReactNode }) => <p className="rounded-2xl border border-dashed border-[#D5D2C5] px-4 py-6 text-center text-sm text-[#6B6D64]">{children}</p>
export function Cabecera({ titulo, sub, volver }: { titulo: string; sub?: ReactNode; volver?: string }) {
  return <div className="mb-4">{volver && <Link href={volver} className="-ml-1 mb-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-[#1F4D27]"><ChevronLeft size={18} />Volver</Link>}
    <h1 className="text-2xl font-bold leading-tight text-[#143026]">{titulo}</h1>{sub && <div className="mt-1 text-sm text-[#6B6D64]">{sub}</div>}</div>
}
export function Hoja({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && cerrar(); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [cerrar])
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={cerrar}>
    <div role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()} className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[#FAF9F5] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-[#143026]">{titulo}</h2><button onClick={cerrar} aria-label="Cerrar" className="-mr-2 grid h-11 w-11 place-items-center"><X size={20} /></button></div>
      <div className="space-y-4">{children}</div></div></div>
}
// Carga una función del portal y la vuelve a pedir al recuperar el foco.
export function useDatos<T = any>(fn: string | null, args: Record<string, unknown> = {}, cadaSeg = 0) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [guardado, setGuardado] = useState(false)
  const k = JSON.stringify(args)
  const cargar = useCallback(async () => {
    if (!fn) return
    try { const r = await leer<T>(fn, JSON.parse(k)); setData(r.data); setGuardado(r.guardado); setError('') } catch (e) { setError((e as Error).message) }
  }, [fn, k])
  useEffect(() => {
    let vivo = true; setData(null)
    cargar(); const f = () => { if (vivo && document.visibilityState === 'visible') cargar() }
    document.addEventListener('visibilitychange', f); addEventListener('ventas:sync', f); addEventListener('online', f)
    const t = cadaSeg ? setInterval(f, cadaSeg * 1000) : undefined
    return () => { vivo = false; document.removeEventListener('visibilitychange', f); removeEventListener('ventas:sync', f); removeEventListener('online', f); clearInterval(t) }
  }, [cargar, cadaSeg])
  return { data, error, guardado, cargar }
}
export function Estado({ d }: { d: { data: unknown; error: string; guardado: boolean } }) {
  if (d.error && !d.data) return <Aviso>{d.error}</Aviso>
  if (!d.data) return <div className="grid place-items-center py-16"><Loader2 className="animate-spin text-[#1F4D27]" aria-label="Cargando" /></div>
  if (d.guardado) return <p className="mb-3 flex items-center gap-2 rounded-xl bg-[#FBEFD0] px-3 py-2 text-xs text-[#7A4F00]"><WifiOff size={14} />Sin conexión: estás viendo la última información guardada.</p>
  return null
}

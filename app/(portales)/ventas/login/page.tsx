'use client'
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { Aviso, boton, campo, Campo } from '../_c/ui'

export default function Login() {
  const [email, setEmail] = useState(''), [clave, setClave] = useState(''), [error, setError] = useState(''), [ocupado, setOcupado] = useState(false)
  async function entrar(e: React.FormEvent) {
    e.preventDefault(); setOcupado(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: clave })
    if (error) { setError(/invalid/i.test(error.message) ? 'Correo o contraseña incorrectos.' : 'No pudimos conectar. Revisa tu señal.'); setOcupado(false); return }
    location.href = '/ventas'
  }
  return <main className="flex min-h-dvh flex-col justify-center bg-[#1F4D27] p-6"><div className="mx-auto w-full max-w-sm">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/logos/brotes-fabrica.jpg" alt="Brotes Asiáticos" className="mx-auto mb-5 h-24 w-24 rounded-2xl object-cover" />
    <h1 className="mb-6 text-center text-2xl font-bold text-white">Portal de Ventas</h1>
    <form onSubmit={entrar} className="space-y-4 rounded-3xl bg-[#FAF9F5] p-5">
      <Campo label="Correo"><input className={campo} type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></Campo>
      <Campo label="Contraseña"><input className={campo} type="password" autoComplete="current-password" required value={clave} onChange={e => setClave(e.target.value)} /></Campo>
      <Aviso>{error}</Aviso>
      <button className={boton} disabled={ocupado}>{ocupado && <Loader2 size={18} className="animate-spin" />}Entrar</button>
    </form></div></main>
}

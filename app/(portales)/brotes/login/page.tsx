'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sprout, Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'

// Login propio del portal del SOCIO (Brotes CRM). Mismo patrón que el portal
// chofer: autentica con la anon key; el candado por rol se fuerza en el servidor
// (endpoints /api/portal/brotes/*) y en el guard del layout.
export default function BrotesLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
    if (authError) {
      setError(
        authError.message.includes('Invalid login credentials')
          ? 'Correo o contraseña incorrectos.'
          : authError.message,
      )
      setLoading(false)
      return
    }
    router.push('/brotes')
    router.refresh()
  }

  return (
    <div className="min-h-screen bg-[#F8EDD9] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-[#1F4D27] flex items-center justify-center mb-4">
            <Sprout className="w-8 h-8 text-[#F8EDD9]" />
          </div>
          <h1 className="text-xl font-bold text-[#1F4D27] tracking-wide">Brotes CRM</h1>
          <p className="text-sm text-[#307139] mt-1">Portal del Socio · Marketing &amp; Growth</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm border border-[#e4e0d4] p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#5b6b60] mb-1.5 uppercase tracking-wide">Correo</label>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="socio@brotesasiaticos.cl"
              className="w-full px-4 py-3 rounded-xl border border-[#e4e0d4] focus:border-[#307139] focus:outline-none focus:ring-2 focus:ring-[#307139]/15 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5b6b60] mb-1.5 uppercase tracking-wide">Contraseña</label>
            <input
              type="password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 rounded-xl border border-[#e4e0d4] focus:border-[#307139] focus:outline-none focus:ring-2 focus:ring-[#307139]/15 text-sm"
            />
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#307139] hover:bg-[#1F4D27] text-white font-semibold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Iniciar sesión
          </button>
        </form>

        <p className="text-center text-xs text-[#5b6b60] mt-6">Alma Libre Group SpA · Brotes Asiáticos</p>
      </div>
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Mail, Lock, ArrowLeft, CheckCircle2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { PALETA, PM_CSS, pmVars, detectarMarca, type MarcaKey } from '@/lib/portal/brand'

// Marca-consciente: un cliente de Brotes NUNCA ve la marca NOMMA.
const SOLICITAR: Record<MarcaKey, string> = {
  brotes: '/solicitud-mayorista',
  nomma: '/#solicitud-mayorista',
}

export default function LoginMayorista() {
  const router = useRouter()
  const [marca, setMarca] = useState<MarcaKey>('brotes')
  const [modo, setModo] = useState<'login' | 'reset'>('login')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [resetOk, setResetOk] = useState(false)

  useEffect(() => { setMarca(detectarMarca()) }, [])

  const pal = PALETA[marca]
  const mq = marca === 'brotes' ? '?marca=brotes' : ''

  async function entrar(e: React.FormEvent) {
    e.preventDefault(); setErr(null); setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: pass })
    if (error) { setErr('Correo o contraseña incorrectos.'); setLoading(false); return }
    router.push('/portal/mayoristas/cuenta' + mq)
  }

  async function recuperar(e: React.FormEvent) {
    e.preventDefault(); setErr(null)
    if (!email.trim()) { setErr('Escribe tu correo.'); return }
    setLoading(true)
    // Endpoint marca-consciente: a Brotes le envía SU correo con token propio durable.
    await fetch('/api/portal/mayoristas/reenviar-acceso', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    }).catch(() => {})
    setResetOk(true); setLoading(false)
  }

  return (
    <div className="pm" style={pmVars(marca)}>
      <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />
      <div className="pm-auth">
        <div className="pm-auth-card" style={{ padding: 0, overflow: 'hidden' }}>
          {/* Cabecera de marca (mismo logo/colores que el portal) */}
          <div style={{ background: 'linear-gradient(135deg,var(--pm-pino2),var(--pm-pino))', padding: '24px 22px 20px', textAlign: 'center' }}>
            {pal.logo
              ? <img src={pal.logo} alt={pal.name} className="pm-auth-logo" />
              : <div className="disp" style={{ color: 'var(--pm-oro2)', fontSize: 20 }}>{pal.name}</div>}
            <p style={{ fontSize: 11, letterSpacing: '.22em', textTransform: 'uppercase', color: 'var(--pm-oro2)', fontWeight: 700, margin: '8px 0 0' }}>Portal Mayorista</p>
          </div>

          <div style={{ padding: '24px 26px 26px' }}>
            {modo === 'reset' ? (
              resetOk ? (
                <div style={{ textAlign: 'center' }}>
                  <CheckCircle2 className="w-12 h-12" style={{ color: 'var(--pm-verde)', margin: '0 auto 8px' }} />
                  <p className="disp" style={{ color: 'var(--pm-pino)', fontSize: 18 }}>Revisa tu correo</p>
                  <p style={{ fontSize: 13, color: 'var(--pm-gris)', marginTop: 4 }}>Si <b>{email}</b> está registrado, te enviamos un enlace para crear una nueva contraseña.</p>
                  <button onClick={() => { setModo('login'); setResetOk(false) }} className="pm-link" style={{ marginTop: 16 }}><ArrowLeft size={14} /> Volver a ingresar</button>
                </div>
              ) : (
                <form onSubmit={recuperar} style={{ display: 'grid', gap: 12 }}>
                  <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--pm-gris)', margin: 0 }}>Te enviaremos un enlace para recuperar tu contraseña.</p>
                  <div className="pm-field-wrap"><Mail size={15} /><input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Tu correo" className="pm-field" /></div>
                  {err && <p className="pm-err">{err}</p>}
                  <button type="submit" disabled={loading} className="pm-btn-gold">{loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Enviar enlace'}</button>
                  <button type="button" onClick={() => { setModo('login'); setErr(null) }} className="pm-link" style={{ justifyContent: 'center' }}><ArrowLeft size={14} /> Volver</button>
                </form>
              )
            ) : (
              <form onSubmit={entrar} style={{ display: 'grid', gap: 12 }}>
                <div className="pm-field-wrap"><Mail size={15} /><input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Tu correo" className="pm-field" /></div>
                <div className="pm-field-wrap"><Lock size={15} /><input type="password" required value={pass} onChange={e => setPass(e.target.value)} placeholder="Contraseña" className="pm-field" /></div>
                {err && <p className="pm-err">{err}</p>}
                <button type="submit" disabled={loading} className="pm-btn-gold">{loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Ingresar'}</button>
                <button type="button" onClick={() => { setModo('reset'); setErr(null) }} className="pm-link" style={{ justifyContent: 'center', fontSize: 12.5 }}>¿Olvidaste tu contraseña?</button>
              </form>
            )}

            <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--pm-gris)', marginTop: 16 }}>¿Aún no eres cliente? <a href={SOLICITAR[marca]} style={{ color: 'var(--pm-verde)', fontWeight: 700 }}>Solicita acceso</a></p>
          </div>
        </div>
      </div>
    </div>
  )
}
